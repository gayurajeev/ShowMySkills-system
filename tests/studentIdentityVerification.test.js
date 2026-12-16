import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { test } from 'node:test';
import mongoose from 'mongoose';

import User from '../api/src/models/User.js';
import VerificationRequest from '../api/src/models/VerificationRequest.js';
import Notification from '../api/src/models/Notification.js';
import Internship from '../api/src/models/Internship.js';
import InternshipAction from '../api/src/models/InternshipAction.js';
import { verificationController } from '../api/src/controllers/verificationController.js';
import { adminController } from '../api/src/controllers/adminController.js';
import { internshipDetails } from '../api/src/controllers/internshipController.js';
import {
  getMyInternshipActions,
  updateInternshipAction,
} from '../api/src/controllers/internshipActionController.js';
import { bookmarkController } from '../api/src/controllers/bookmarkController.js';
import { bookmarkService } from '../api/src/services/bookmarkService.js';
import { requireVerifiedStudentChatAccess } from '../api/src/controllers/chatController.js';
import { applicationController } from '../api/src/controllers/applicationController.js';
import { storageService } from '../api/src/services/storageService.js';
import {
  extractAndValidateStudentIdUploads,
  validateUploadedFile,
} from '../api/src/services/uploadService.js';
import { sanitizeUserForClient, validateRoleSettingsPayload } from '../api/src/utils/roleSettingsPolicy.js';
import {
  extractLatestAdminMessageFromRequest,
  sanitizeVerificationRequest,
} from '../api/src/utils/verificationSerializer.js';
import {
  PENDING_DISCOVERY_ACTION_LIMIT,
  evaluateStudentEligibility,
  hasGraduationYearPassed,
} from '../api/src/utils/studentVerificationPolicy.js';
import {
  LOGIN_VERIFICATION_REMINDER_DURATION_MS,
  buildStagedBatchPayload,
  canStudentSubmitVerification,
  clearLoginVerificationReminderState,
  consumeLoginVerificationReminder,
  getLatestAdminVerificationMessage,
  getSubmittedVerificationDetails,
  isDraftDecisionValid,
  markLoginVerificationReminderPending,
  mergeStudentIdFileSelection,
  sortVerificationRequestsFifo,
  validateAdminActionDialog,
  validateStudentIdFile,
  validateStudentIdSelection,
} from '../web/src/features/verification/verificationUtils.mjs';
import {
  VERIFICATION_REMINDER_DESCRIPTION,
  VERIFICATION_REMINDER_PATH,
  getModalFocusableElements,
  getNextTrapTarget,
  lockBodyScroll,
  processReminderKeyDown,
  restoreReminderFocus,
} from '../web/src/features/verification/reminderModalUtils.mjs';
import {
  deriveStudentEligibilityFromUser,
  filterSavedInternshipActions,
  resolveSavedPageAccess,
  resolveStudentActionGate,
} from '../web/src/features/internships/feedUtils.mjs';

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
  };
}

function makeQueryChain(value) {
  const promise = Promise.resolve(value);
  promise.select = () => promise;
  promise.populate = () => promise;
  promise.sort = () => promise;
  promise.lean = () => promise;
  return promise;
}

test('Schema & Upload Validation: rejects invalid types/sizes and supports on_hold, auditHistory, and graduationYear lock', () => {
  assert.deepEqual([...VerificationRequest.schema.path('status').enumValues], [
    'pending',
    'on_hold',
    'approved',
    'rejected',
  ]);
  assert.ok(VerificationRequest.schema.paths.auditHistory);
  assert.ok(VerificationRequest.schema.paths.confirmedGraduationYear);
  assert.ok(User.schema.paths.graduationYearVerified);
  assert.ok(User.schema.paths.studentVerificationStatus);
  assert.ok(User.schema.paths.pendingVerificationActionCount);

  // Backend upload rule validation
  const okPdf = validateUploadedFile(
    { originalname: 'id.pdf', mimetype: 'application/pdf', size: 1024, buffer: Buffer.from('pdf') },
    'studentIdDocument',
    { requireExtension: true }
  );
  assert.equal(okPdf.valid, true);

  const badType = validateUploadedFile(
    { originalname: 'script.exe', mimetype: 'application/x-msdownload', size: 100, buffer: Buffer.from('x') },
    'studentIdDocument',
    { requireExtension: true }
  );
  assert.equal(badType.valid, false);
  assert.equal(badType.statusCode, 400);

  const oversized = validateUploadedFile(
    { originalname: 'big.png', mimetype: 'image/png', size: 6 * 1024 * 1024, buffer: Buffer.alloc(10) },
    'studentIdDocument',
    { requireExtension: true }
  );
  assert.equal(oversized.valid, false);

  // Client upload validation
  assert.equal(validateStudentIdFile({ name: 'card.jpg', type: 'image/jpeg', size: 2048 }).valid, true);
  assert.equal(validateStudentIdFile({ name: 'bad.gif', type: 'image/gif', size: 100 }).valid, false);
  assert.equal(validateStudentIdFile({ name: 'big.pdf', type: 'application/pdf', size: 6 * 1024 * 1024 }).valid, false);
});

test('Private ID Upload & Owner/Admin-Only Document Retrieval & Retention Deletion', async (t) => {
  const validId = new mongoose.Types.ObjectId().toString();
  const ownerId = new mongoose.Types.ObjectId().toString();
  const otherStudentId = new mongoose.Types.ObjectId().toString();
  const adminId = new mongoose.Types.ObjectId().toString();

  const origFindById = VerificationRequest.findById;
  const origExistsReq = VerificationRequest.exists;
  const origDeleteOne = VerificationRequest.deleteOne;
  const origDownload = storageService.downloadFile;
  const origDeleteSuperseded = storageService.deleteSupersededFile;
  const origIsConfigured = storageService.isConfigured;
  const origUserExists = User.exists;

  let deletedFileId = null;

  VerificationRequest.findById = (id) => {
    if (String(id) !== validId) return makeQueryChain(null);
    return makeQueryChain({
      _id: validId,
      user: ownerId,
      status: 'rejected',
      docFileId: 'storage-id-card-01',
      docName: 'student_id.png',
      docMimeType: 'image/png',
    });
  };
  storageService.downloadFile = async (fileId) => ({
    buffer: Buffer.from('PNGDATA'),
    mimeType: 'image/png',
    fileName: `${fileId}.png`,
  });
  storageService.isConfigured = () => true;
  VerificationRequest.exists = async () => false;
  VerificationRequest.deleteOne = async () => ({ deletedCount: 1 });
  User.exists = async () => false;
  storageService.deleteSupersededFile = async ({ fileId }) => {
    deletedFileId = fileId;
    return { deleted: true };
  };

  t.after(() => {
    VerificationRequest.findById = origFindById;
    VerificationRequest.exists = origExistsReq;
    VerificationRequest.deleteOne = origDeleteOne;
    storageService.downloadFile = origDownload;
    storageService.deleteSupersededFile = origDeleteSuperseded;
    storageService.isConfigured = origIsConfigured;
    User.exists = origUserExists;
  });

  // Unrelated student denied 403
  const forbiddenRes = createMockRes();
  await verificationController.getDocument(
    { params: { id: validId }, user: { id: otherStudentId, role: 'student' } },
    forbiddenRes,
    () => {}
  );
  assert.equal(forbiddenRes.statusCode, 403);

  // Company account denied 403
  const companyRes = createMockRes();
  await verificationController.getDocument(
    { params: { id: validId }, user: { id: otherStudentId, role: 'company' } },
    companyRes,
    () => {}
  );
  assert.equal(companyRes.statusCode, 403);

  // Owner student allowed 200 with no-store private headers
  const ownerRes = createMockRes();
  await verificationController.getDocument(
    { params: { id: validId }, user: { id: ownerId, role: 'student' } },
    ownerRes,
    () => {}
  );
  assert.equal(ownerRes.statusCode, 200);
  assert.equal(ownerRes.headers['cache-control'], 'private, no-store');
  assert.equal(ownerRes.headers['x-content-type-options'], 'nosniff');
  assert.equal(Buffer.isBuffer(ownerRes.body), true);

  // Admin allowed 200
  const adminRes = createMockRes();
  await verificationController.getDocument(
    { params: { id: validId }, user: { id: adminId, role: 'admin' } },
    adminRes,
    () => {}
  );
  assert.equal(adminRes.statusCode, 200);

  // Retention cleanup removes storage object ONLY on permanent admin delete
  const delRes = createMockRes();
  await verificationController.permanentDelete(
    { params: { id: validId }, user: { id: adminId, role: 'admin' } },
    delRes,
    () => {}
  );
  assert.equal(delRes.statusCode, 200);
  assert.equal(deletedFileId, 'storage-id-card-01');
  assert.equal(delRes.body.data.fileDeleted, true);

  // Verify app.js blocks public /uploads/college-ids static serving
  const appSource = await fs.readFile(new URL('../api/src/app.js', import.meta.url), 'utf8');
  assert.match(appSource, /app\.use\('\/uploads\/college-ids'/);
  assert.match(appSource, /status\(403\)/);
});

test('Sanitization: strips raw ID document URLs/fileIds from user and verification payloads', () => {
  const sanitizedUser = sanitizeUserForClient({
    _id: 'u1',
    role: 'student',
    name: 'Dev Student',
    collegeIdDocument: 'https://storage.xyphx.com/private/secret-id.png',
    collegeIdDocumentFileId: 'file_secret_123',
    studentVerificationStatus: 'pending',
    graduationYear: 2027,
    graduationYearVerified: false,
    password: 'hash',
    refreshTokens: [],
  });

  assert.equal(sanitizedUser.collegeIdDocument, undefined);
  assert.equal(sanitizedUser.collegeIdDocumentFileId, undefined);
  assert.equal(sanitizedUser.hasCollegeIdDocument, true);
  assert.equal(sanitizedUser.studentVerificationStatus, 'pending');
  assert.equal(sanitizedUser.studentEligibility.canOpenDetails, false);
  assert.equal(sanitizedUser.studentEligibility.canBrowseListings, true);

  const publicVer = sanitizeVerificationRequest(
    {
      _id: 'v1',
      role: 'student',
      type: 'College ID Document',
      docUrl: 'https://storage.xyphx.com/private/secret-id.png',
      docFileId: 'file_secret_123',
      docName: 'id.png',
      status: 'pending',
    },
    { viewerRole: 'company' }
  );
  assert.equal(publicVer.docUrl, undefined);
  assert.equal(publicVer.docFileId, undefined);
  assert.equal(publicVer.documentEndpoint, '');

  const adminVer = sanitizeVerificationRequest(
    {
      _id: 'v1',
      role: 'student',
      type: 'College ID Document',
      docUrl: 'https://storage.xyphx.com/private/secret-id.png',
      docFileId: 'file_secret_123',
      docName: 'id.png',
      status: 'pending',
    },
    { viewerRole: 'admin' }
  );
  assert.equal(adminVer.docUrl, undefined);
  assert.equal(adminVer.docFileId, undefined);
  assert.equal(adminVer.documentEndpoint, '/api/verifications/v1/document');
});

test('FIFO Ordering, Held Requests, Staged Batch Save, Notifications & Graduation Year Locking', async (t) => {
  const oldest = { id: '2', createdAt: '2026-01-01T10:00:00Z', status: 'pending' };
  const middle = { id: '3', createdAt: '2026-01-02T10:00:00Z', status: 'pending' };
  const newest = { id: '1', createdAt: '2026-01-03T10:00:00Z', status: 'pending' };
  const sorted = sortVerificationRequestsFifo([newest, middle, oldest]);
  assert.deepEqual(
    sorted.map((i) => i.id),
    ['2', '3', '1']
  );

  // Staged validation requires graduation year & non-empty message before approving a student, and internalNote for Hold
  const studentReqMissingYear = {
    id: 'r1',
    role: 'student',
    status: 'pending',
    graduationYear: null,
  };
  assert.equal(isDraftDecisionValid(studentReqMissingYear, { status: 'approved' }), false);
  assert.equal(
    isDraftDecisionValid(studentReqMissingYear, { status: 'approved', graduationYear: '2027' }),
    false
  );
  assert.equal(
    isDraftDecisionValid(studentReqMissingYear, {
      status: 'approved',
      graduationYear: '2027',
      message: 'Verified cleanly!',
    }),
    true
  );
  assert.equal(isDraftDecisionValid(studentReqMissingYear, { status: 'on_hold' }), false);
  assert.equal(
    isDraftDecisionValid(studentReqMissingYear, { status: 'on_hold', internalNote: 'Checking registrar' }),
    true
  );
  assert.equal(isDraftDecisionValid(studentReqMissingYear, { message: 'Upload clearer image' }), true);

  const batchPayload = buildStagedBatchPayload([studentReqMissingYear], {
    r1: { status: 'approved', graduationYear: '2027', message: 'Welcome verified student!' },
  });
  assert.equal(batchPayload.length, 1);
  assert.equal(batchPayload[0].graduationYear, 2027);

  // Batch controller: requires valid gradYear for student approval, saves approval/hold/message & creates notifications
  const reqId1 = new mongoose.Types.ObjectId().toString();
  const reqId2 = new mongoose.Types.ObjectId().toString();
  const stuId1 = new mongoose.Types.ObjectId().toString();
  const stuId2 = new mongoose.Types.ObjectId().toString();
  const adminId = new mongoose.Types.ObjectId().toString();

  const origVerFind = VerificationRequest.find;
  const origVerUpdate = VerificationRequest.findByIdAndUpdate;
  const origUserUpdate = User.findByIdAndUpdate;
  const origNotifCreate = Notification.create;

  const createdNotifications = [];
  const updatedUsers = {};
  const updatedReqs = {};

  VerificationRequest.find = () =>
    makeQueryChain([
      {
        _id: reqId1,
        role: 'student',
        status: 'pending',
        graduationYear: null,
        user: { _id: stuId1, name: 'Missing Year Student', role: 'student', graduationYear: null },
      },
      {
        _id: reqId2,
        role: 'student',
        status: 'pending',
        graduationYear: 2027,
        user: { _id: stuId2, name: 'Held Student', role: 'student', graduationYear: 2027 },
      },
    ]);

  VerificationRequest.findByIdAndUpdate = (id, update) => {
    updatedReqs[String(id)] = update;
    return makeQueryChain({
      _id: id,
      role: 'student',
      status: update.$set.status,
      graduationYear: update.$set.graduationYear ?? null,
      confirmedGraduationYear: update.$set.confirmedGraduationYear ?? null,
      user: { _id: String(id) === reqId1 ? stuId1 : stuId2, name: 'Student', role: 'student' },
    });
  };
  User.findByIdAndUpdate = async (id, update) => {
    updatedUsers[String(id)] = update.$set;
    return { _id: id };
  };
  Notification.create = async (payload) => {
    createdNotifications.push(payload);
    return payload;
  };

  t.after(() => {
    VerificationRequest.find = origVerFind;
    VerificationRequest.findByIdAndUpdate = origVerUpdate;
    User.findByIdAndUpdate = origUserUpdate;
    Notification.create = origNotifCreate;
  });

  // Attempting batch approve when student has no graduationYear fails cleanly without mutating DB
  const failBatchRes = createMockRes();
  await adminController.batchReviewVerifications(
    {
      user: { id: adminId, role: 'admin' },
      body: { decisions: [{ id: reqId1, status: 'approved' }] },
    },
    failBatchRes,
    () => {}
  );
  assert.equal(failBatchRes.statusCode, 400);
  assert.equal(Object.keys(updatedReqs).length, 0);

  // Attempting batch approve without student notification message fails cleanly without mutating DB
  const failNoMsgRes = createMockRes();
  await adminController.batchReviewVerifications(
    {
      user: { id: adminId, role: 'admin' },
      body: { decisions: [{ id: reqId1, status: 'approved', graduationYear: 2028 }] },
    },
    failNoMsgRes,
    () => {}
  );
  assert.equal(failNoMsgRes.statusCode, 400);
  assert.equal(Object.keys(updatedReqs).length, 0);

  // Batch save with confirmed gradYear + approval message + on_hold internalNote & student notification message
  const okBatchRes = createMockRes();
  await adminController.batchReviewVerifications(
    {
      user: { id: adminId, role: 'admin' },
      body: {
        decisions: [
          {
            id: reqId1,
            status: 'approved',
            graduationYear: 2028,
            message: 'Welcome! Your student profile is verified.',
          },
          {
            id: reqId2,
            status: 'on_hold',
            internalNote: 'ID glare detected',
            message: 'Please upload a clearer photo.',
          },
        ],
      },
    },
    okBatchRes,
    () => {}
  );
  assert.equal(okBatchRes.statusCode, 200);
  assert.equal(updatedUsers[stuId1].collegeIdVerified, true);
  assert.equal(updatedUsers[stuId1].graduationYear, 2028);
  assert.equal(updatedUsers[stuId1].graduationYearVerified, true);
  assert.equal(updatedReqs[reqId1].$set.confirmedGraduationYear, 2028);
  assert.equal(updatedUsers[stuId2].studentVerificationStatus, 'on_hold');
  assert.equal(updatedReqs[reqId2].$set.status, 'on_hold');
  assert.equal(createdNotifications.length, 2);
  assert.equal(createdNotifications[1].type, 'verification');
  assert.equal(createdNotifications[1].desc, 'Please upload a clearer photo.');

  // Verified student CANNOT edit graduationYear via profile update policy
  assert.throws(
    () =>
      validateRoleSettingsPayload(
        'student',
        { graduationYear: 2030 },
        { role: 'student', email: 's@uni.edu', graduationYear: 2028, graduationYearVerified: true }
      ),
    (err) => err.statusCode === 403
  );

  // Student resubmission allowed only for rejected / on_hold / not_submitted, not pending/approved
  assert.equal(canStudentSubmitVerification('rejected'), true);
  assert.equal(canStudentSubmitVerification('on_hold'), true);
  assert.equal(canStudentSubmitVerification('not_submitted'), true);
  assert.equal(canStudentSubmitVerification('pending'), false);
  assert.equal(canStudentSubmitVerification('approved'), false);
});

test('Internship Access Policy: Guest, Unverified, Pending (5-action cap), Approved, Expired Grad Year, Company & Admin', async (t) => {
  const currentYear = new Date().getFullYear();
  assert.equal(hasGraduationYearPassed(currentYear - 1), true);
  assert.equal(hasGraduationYearPassed(currentYear), false);
  assert.equal(hasGraduationYearPassed(currentYear + 1), false);

  const internshipId = new mongoose.Types.ObjectId().toString();
  const studentId = new mongoose.Types.ObjectId().toString();

  const origUserFindById = User.findById;
  const origUserFindOneAndUpdate = User.findOneAndUpdate;
  const origInternshipFindById = Internship.findById;
  const origInternshipFindOne = Internship.findOne;
  const origActionCount = InternshipAction.countDocuments;
  const origActionUpdate = InternshipAction.findOneAndUpdate;

  let currentMockStudent = {
    _id: studentId,
    role: 'student',
    graduationYear: currentYear + 1,
    graduationYearVerified: false,
    collegeIdVerified: false,
    studentVerificationStatus: 'pending',
    pendingVerificationActionCount: 0,
  };

  User.findById = () => makeQueryChain(currentMockStudent);
  User.findOneAndUpdate = (filter) => {
    const limit = filter?.pendingVerificationActionCount?.$lt ?? PENDING_DISCOVERY_ACTION_LIMIT;
    if (currentMockStudent.pendingVerificationActionCount >= limit) {
      return makeQueryChain(null);
    }
    currentMockStudent.pendingVerificationActionCount += 1;
    return makeQueryChain(currentMockStudent);
  };
  Internship.findById = () => makeQueryChain({ _id: internshipId, role: 'SWE Intern', status: 'active' });
  Internship.findOne = () => makeQueryChain({ _id: internshipId, role: 'SWE Intern', status: 'active' });
  InternshipAction.countDocuments = async () => currentMockStudent.pendingVerificationActionCount;
  InternshipAction.findOneAndUpdate = async (_filter, update) => ({
    internship: internshipId,
    decision: update.$set.decision || null,
    saved: Boolean(update.$set.saved),
  });

  t.after(() => {
    User.findById = origUserFindById;
    User.findOneAndUpdate = origUserFindOneAndUpdate;
    Internship.findById = origInternshipFindById;
    Internship.findOne = origInternshipFindOne;
    InternshipAction.countDocuments = origActionCount;
    InternshipAction.findOneAndUpdate = origActionUpdate;
  });

  // 1. Guest blocked from details with 401 LOGIN_REQUIRED
  const guestDetailRes = createMockRes();
  await internshipDetails({ params: { id: internshipId }, user: null }, guestDetailRes, () => {});
  assert.equal(guestDetailRes.statusCode, 401);
  assert.equal(guestDetailRes.body.code, 'LOGIN_REQUIRED');

  // 2. Pending student blocked from details & saving (403 VERIFICATION_REQUIRED)
  const pendingDetailRes = createMockRes();
  await internshipDetails(
    { params: { id: internshipId }, user: { id: studentId, role: 'student' } },
    pendingDetailRes,
    () => {}
  );
  assert.equal(pendingDetailRes.statusCode, 403);
  assert.equal(pendingDetailRes.body.code, 'VERIFICATION_REQUIRED');

  const pendingSaveRes = createMockRes();
  await updateInternshipAction(
    { params: { id: internshipId }, body: { action: 'saved' }, user: { id: studentId, role: 'student' } },
    pendingSaveRes,
    () => {}
  );
  assert.equal(pendingSaveRes.statusCode, 403);
  assert.equal(pendingSaveRes.body.code, 'VERIFICATION_REQUIRED');

  // 3. Unverified & pending students can freely Accept/Reject (Skip/Accept) without a notification banner or action cap
  for (const status of ['not_submitted', 'pending']) {
    currentMockStudent = {
      ...currentMockStudent,
      collegeIdVerified: false,
      studentVerificationStatus: status,
    };
    for (let i = 1; i <= 6; i++) {
      const action = i % 2 === 0 ? 'rejected' : 'accepted';
      const uiGate = resolveStudentActionGate({
        eligibility: deriveStudentEligibilityFromUser(currentMockStudent),
        action,
      });
      assert.equal(uiGate.blocked, false);
      assert.equal(uiGate.banner, null);

      const res = createMockRes();
      await updateInternshipAction(
        {
          params: { id: internshipId },
          body: { action },
          user: { id: studentId, role: 'student' },
        },
        res,
        () => {}
      );
      assert.equal(res.statusCode, 200);
    }
  }

  // 4. Approved non-expired student unlocks details & saving
  currentMockStudent = {
    ...currentMockStudent,
    collegeIdVerified: true,
    studentVerificationStatus: 'approved',
    graduationYear: currentYear,
    graduationYearVerified: true,
  };
  const verifiedDetailRes = createMockRes();
  await internshipDetails(
    { params: { id: internshipId }, user: { id: studentId, role: 'student' } },
    verifiedDetailRes,
    () => {}
  );
  assert.equal(verifiedDetailRes.statusCode, 200);

  const verifiedSaveRes = createMockRes();
  await updateInternshipAction(
    { params: { id: internshipId }, body: { action: 'saved' }, user: { id: studentId, role: 'student' } },
    verifiedSaveRes,
    () => {}
  );
  assert.equal(verifiedSaveRes.statusCode, 200);

  // 5. Verified student whose graduation year has passed is blocked with GRADUATION_EXPIRED
  currentMockStudent = {
    ...currentMockStudent,
    graduationYear: currentYear - 1,
    graduationYearVerified: true,
  };
  const expiredDetailRes = createMockRes();
  await internshipDetails(
    { params: { id: internshipId }, user: { id: studentId, role: 'student' } },
    expiredDetailRes,
    () => {}
  );
  assert.equal(expiredDetailRes.statusCode, 403);
  assert.equal(expiredDetailRes.body.code, 'GRADUATION_EXPIRED');

  const expiredActionRes = createMockRes();
  await updateInternshipAction(
    { params: { id: internshipId }, body: { action: 'accepted' }, user: { id: studentId, role: 'student' } },
    expiredActionRes,
    () => {}
  );
  assert.equal(expiredActionRes.statusCode, 403);
  assert.equal(expiredActionRes.body.code, 'GRADUATION_EXPIRED');

  // 6. Company and Admin retain unrestricted access to details
  for (const role of ['company', 'admin']) {
    const res = createMockRes();
    await internshipDetails(
      { params: { id: internshipId }, user: { id: new mongoose.Types.ObjectId().toString(), role } },
      res,
      () => {}
    );
    assert.equal(res.statusCode, 200);
  }
});

test('Login 3-second verification reminder triggers once per login and UI completion banner exposes Verify profile', async () => {
  assert.equal(LOGIN_VERIFICATION_REMINDER_DURATION_MS, 3000);
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  const unverifiedStudent = { role: 'student', collegeIdVerified: false };
  markLoginVerificationReminderPending(mockStorage);
  assert.equal(consumeLoginVerificationReminder(unverifiedStudent, mockStorage), true);
  // Repeated renders/navigations do NOT re-trigger
  assert.equal(consumeLoginVerificationReminder(unverifiedStudent, mockStorage), false);

  // Logout clears state for next login
  clearLoginVerificationReminderState(mockStorage);
  markLoginVerificationReminderPending(mockStorage);
  assert.equal(consumeLoginVerificationReminder({ role: 'student', collegeIdVerified: true }, mockStorage), false);

  const bannerSource = await fs.readFile(
    new URL('../web/src/features/profile/CompletionBanner.jsx', import.meta.url),
    'utf8'
  );
  assert.match(bannerSource, /href="\/verification"/);
  assert.match(bannerSource, /Verify profile/);

  const adminPageSource = await fs.readFile(
    new URL('../web/src/app/admin/verifications/page.jsx', import.meta.url),
    'utf8'
  );
  assert.match(adminPageSource, /sticky-save-approve-bar/);
  assert.match(adminPageSource, /Save and Approve/);
  assert.match(adminPageSource, /id:\s*"on_hold",\s*label:\s*"On Hold"/);
  assert.match(adminPageSource, /filter-tab-\$\{chip\.id\}/);
});

test('Controller Integration: submit upload, resubmission guard, FIFO getVerifications, and application eligibility gates', async (t) => {
  const userId = new mongoose.Types.ObjectId().toString();
  const internshipId = new mongoose.Types.ObjectId().toString();
  const currentYear = new Date().getFullYear();

  const origUserFindById = User.findById;
  const origUserUpdate = User.findByIdAndUpdate;
  const origVerFindOne = VerificationRequest.findOne;
  const origVerCreate = VerificationRequest.create;
  const origVerFind = VerificationRequest.find;
  const origUploadFile = storageService.uploadFile;
  const origIntFindById = Internship.findById;

  let storedUser = {
    _id: userId,
    role: 'student',
    college: 'NIT',
    branch: 'CSE',
    graduationYear: currentYear + 1,
    graduationYearVerified: false,
    collegeIdVerified: false,
    studentVerificationStatus: 'not_submitted',
  };
  let latestReqDoc = null;
  let capturedSort = null;

  User.findById = () => makeQueryChain(storedUser);
  User.findByIdAndUpdate = async (_id, update) => {
    storedUser = { ...storedUser, ...(update.$set || {}) };
    return storedUser;
  };
  VerificationRequest.findOne = () => makeQueryChain(latestReqDoc);
  VerificationRequest.create = async (payload) => {
    latestReqDoc = { _id: new mongoose.Types.ObjectId().toString(), ...payload };
    return latestReqDoc;
  };
  VerificationRequest.find = () => {
    const chain = Promise.resolve([
      { _id: '1', createdAt: new Date('2026-01-01T00:00:00Z'), status: 'pending', role: 'student', type: 'College ID Document', user: { name: 'First Student', email: 'first@edu.test' } },
      { _id: '2', createdAt: new Date('2026-01-02T00:00:00Z'), status: 'pending', role: 'student', type: 'College ID Document', user: { name: 'Second Student', email: 'second@edu.test' } },
    ]);
    chain.populate = () => chain;
    chain.sort = (sortArg) => {
      capturedSort = sortArg;
      return chain;
    };
    return chain;
  };
  storageService.uploadFile = async ({ originalName, mimeType, buffer }) => ({
    fileId: 'priv_file_999',
    url: 'https://storage.xyphx.test/internal/priv_file_999',
    originalName,
    mimeType,
    sizeBytes: buffer.length,
  });
  Internship.findById = async () => ({ _id: internshipId, role: 'Intern', status: 'active' });

  t.after(() => {
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserUpdate;
    VerificationRequest.findOne = origVerFindOne;
    VerificationRequest.create = origVerCreate;
    VerificationRequest.find = origVerFind;
    storageService.uploadFile = origUploadFile;
    Internship.findById = origIntFindById;
  });

  // 1. Initial submission uploads to centralized storage and omits raw docUrl
  const subRes = createMockRes();
  await verificationController.submit(
    {
      user: { id: userId, role: 'student' },
      body: { institution: 'NIT', graduationYear: String(currentYear + 1) },
      file: { originalname: 'id.jpg', mimetype: 'image/jpeg', size: 1024, buffer: Buffer.from('jpg') },
    },
    subRes,
    (err) => { throw err; }
  );
  assert.equal(subRes.statusCode, 201);
  assert.equal(subRes.body.data.status, 'pending');
  assert.equal(subRes.body.data.docUrl, undefined);
  assert.equal(subRes.body.data.docFileId, undefined);
  assert.equal(storedUser.studentVerificationStatus, 'pending');

  // 2. Duplicate submission while pending is blocked with 409 Conflict
  const dupRes = createMockRes();
  await verificationController.submit(
    {
      user: { id: userId, role: 'student' },
      body: { institution: 'NIT' },
      file: { originalname: 'id2.jpg', mimetype: 'image/jpeg', size: 1024, buffer: Buffer.from('jpg') },
    },
    dupRes,
    (err) => { throw err; }
  );
  assert.equal(dupRes.statusCode, 409);

  // 3. Resubmission allowed after admin rejects or places on_hold
  storedUser.studentVerificationStatus = 'rejected';
  latestReqDoc = { ...latestReqDoc, status: 'rejected', changesRequested: true };
  const resubRes = createMockRes();
  await verificationController.submit(
    {
      user: { id: userId, role: 'student' },
      body: { institution: 'NIT', notes: 'Updated scan' },
      file: { originalname: 'id-clear.png', mimetype: 'image/png', size: 2048, buffer: Buffer.from('png') },
    },
    resubRes,
    (err) => { throw err; }
  );
  assert.equal(resubRes.statusCode, 201);
  assert.equal(resubRes.body.data.auditHistory[0].action, 'resubmitted');

  // 4. FIFO queue ordering uses ascending createdAt
  const queueRes = createMockRes();
  await adminController.getVerifications(
    { query: { status: 'pending', search: 'First' } },
    queueRes,
    (err) => { throw err; }
  );
  assert.equal(queueRes.statusCode, 200);
  assert.deepEqual(capturedSort, { createdAt: 1, _id: 1 });
  assert.equal(queueRes.body.data.length, 1);
  assert.equal(queueRes.body.data[0].user.name, 'First Student');

  // 5. Unverified & expired students blocked from applying via POST /api/applications
  const unverifiedApplyRes = createMockRes();
  await applicationController.apply(
    { user: { id: userId, role: 'student' }, body: { internshipId } },
    unverifiedApplyRes,
    (err) => { throw err; }
  );
  assert.equal(unverifiedApplyRes.statusCode, 403);
  assert.equal(unverifiedApplyRes.body.code, 'VERIFICATION_REQUIRED');

  storedUser = {
    ...storedUser,
    collegeIdVerified: true,
    studentVerificationStatus: 'approved',
    graduationYear: currentYear - 1,
    graduationYearVerified: true,
  };
  const expiredApplyRes = createMockRes();
  await applicationController.apply(
    { user: { id: userId, role: 'student' }, body: { internshipId } },
    expiredApplyRes,
    (err) => { throw err; }
  );
  assert.equal(expiredApplyRes.statusCode, 403);
  assert.equal(expiredApplyRes.body.code, 'GRADUATION_EXPIRED');
});

test('Student Settings Layout: single Resume section after Bio & Career Statement and reachable verification with camera/upload choices', async () => {
  const settingsSource = await fs.readFile(
    new URL('../web/src/app/settings/page.jsx', import.meta.url),
    'utf-8'
  );

  // Only one ResumeManager instance in Settings, strictly inside student role block after Bio & Career Statement
  const resumeMatches = settingsSource.match(/<ResumeManager/g) || [];
  assert.equal(resumeMatches.length, 1);

  const studentSectionStart = settingsSource.indexOf('effectiveRole === "student"');
  const bioPos = settingsSource.indexOf('Bio & Career Statement', studentSectionStart);
  const resumePos = settingsSource.indexOf('<ResumeManager', studentSectionStart);
  assert(studentSectionStart !== -1);
  assert(bioPos > studentSectionStart);
  assert(resumePos > bioPos, 'Resume upload section must appear after Bio & Career Statement');

  // Verification option reachable inside student Settings with camera + upload choices and link to /verification
  const verificationSectionPos = settingsSource.indexOf('data-testid="settings-student-verification"');
  assert(verificationSectionPos > studentSectionStart);
  const verificationSection = settingsSource.slice(verificationSectionPos, verificationSectionPos + 6500);
  assert(verificationSection.includes('href="/verification"'));
  assert(verificationSection.includes('capture="environment"'));
  assert(verificationSection.includes('Take ID Photo (Camera)'));
  assert(verificationSection.includes('Upload ID File'));
  assert(settingsSource.includes('validateStudentIdFile'));
  assert(verificationSection.includes('handleSubmitStudentVerification'));
  // Must not render a nested <form> inside the outer Settings profile <form>
  assert(!verificationSection.includes('<form'));
});

test('Student verification reminder modal: centered blurred dialog, navigation, Escape/close dismissal, focus & scroll lock recovery', async () => {
  // 1. Target navigation route stays wired to the verification page
  assert.equal(VERIFICATION_REMINDER_PATH, '/verification');

  // 2. Focusable elements + Tab / Shift+Tab wrap inside the modal + Escape closes it
  const closeBtn = { id: 'close', focused: false, focus() { this.focused = true; } };
  const ctaLink = { id: 'cta', focused: false, focus() { this.focused = true; } };
  const mockContainer = {
    querySelectorAll: () => [closeBtn, ctaLink],
  };
  const focusables = getModalFocusableElements(mockContainer);
  assert.deepEqual(focusables, [closeBtn, ctaLink]);

  assert.equal(getNextTrapTarget({ focusableElements: focusables, activeElement: ctaLink, shiftKey: false }), closeBtn);
  assert.equal(getNextTrapTarget({ focusableElements: focusables, activeElement: closeBtn, shiftKey: true }), ctaLink);

  let dismissedReason = null;
  const escOutcome = processReminderKeyDown({
    key: 'Escape',
    focusableElements: focusables,
    onDismiss: (reason) => { dismissedReason = reason; },
  });
  assert.equal(escOutcome.handled, true);
  assert.equal(escOutcome.action, 'close');
  assert.equal(dismissedReason, 'escape');

  const tabOutcome = processReminderKeyDown({
    key: 'Tab',
    shiftKey: false,
    activeElement: ctaLink,
    focusableElements: focusables,
  });
  assert.deepEqual(tabOutcome, { handled: true, action: 'trap', target: closeBtn });

  // 3. Body scroll lock restores previous overflow value cleanly after closing (idempotent)
  const triggerElement = { focused: false, focus() { this.focused = true; } };
  const mockDoc = {
    body: { style: { overflow: 'auto' } },
    contains: (el) => el === triggerElement,
  };
  const unlockScroll = lockBodyScroll(mockDoc);
  assert.equal(mockDoc.body.style.overflow, 'hidden');
  unlockScroll();
  unlockScroll();
  assert.equal(mockDoc.body.style.overflow, 'auto');

  // 4. Focus restoration skips body and restores to prior interactive element if still mounted
  assert.equal(restoreReminderFocus(mockDoc.body, mockDoc), false);
  assert.equal(restoreReminderFocus(triggerElement, mockDoc), true);
  assert.equal(triggerElement.focused, true);

  // 5. DashboardHeader and StudentVerificationReminderModal UI contracts
  const headerSource = await fs.readFile(
    new URL('../web/src/components/DashboardHeader.jsx', import.meta.url),
    'utf-8'
  );
  const modalSource = await fs.readFile(
    new URL('../web/src/components/StudentVerificationReminderModal.jsx', import.meta.url),
    'utf-8'
  );

  assert(headerSource.includes('StudentVerificationReminderModal'));
  assert(headerSource.includes('isOpen={showVerifyReminder && role === "student"}'));
  assert(headerSource.includes('dismissVerifyReminder'));
  assert(headerSource.includes('LOGIN_VERIFICATION_REMINDER_DURATION_MS'));
  assert(!headerSource.includes('Verify Now →'), 'Old horizontal banner markup should be removed from DashboardHeader');

  // Modal renders via full-screen light dimmed + blurred portal backdrop and unmounts cleanly when closed
  assert(modalSource.includes('createPortal'));
  assert(modalSource.includes('fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/35 backdrop-blur-[2px]'));
  assert(modalSource.replaceAll('\r','').includes('if (!isOpen || !mounted || typeof document === "undefined") {\n    return null;'));
  assert(modalSource.includes('role="dialog"'));
  assert(modalSource.includes('aria-modal="true"'));
  assert(modalSource.includes('aria-labelledby="verification-reminder-title"'));
  assert(modalSource.includes('aria-describedby="verification-reminder-description"'));
  assert(modalSource.includes('max-w-[340px] sm:max-w-[360px]'));
  assert(modalSource.includes('Student Verification Needed'));
  assert(modalSource.includes('VERIFICATION_REMINDER_DESCRIPTION'));
  assert(modalSource.includes('Verify Profile'));
  assert(modalSource.includes('href = VERIFICATION_REMINDER_PATH'));
  assert(modalSource.includes('href={href}'));
  assert(modalSource.includes('aria-label="Close verification reminder"'));
  assert(modalSource.includes('handleDismiss("backdrop")'));
  assert(modalSource.includes('shouldRestoreFocusRef.current = false'));
  assert(modalSource.includes('unlockScroll()'));
});

test('Verification reminder wording & discovery card detail-click stays on discovery page for unverified/pending students', async () => {
  // 1. Shortened popup copy prompts students concisely to upload their college ID
  assert.equal(
    VERIFICATION_REMINDER_DESCRIPTION,
    'Verify your student status by uploading your college ID.'
  );

  // 2. Unverified and pending students attempting to open internship details are blocked on discovery
  const unverifiedElig = deriveStudentEligibilityFromUser({
    role: 'student',
    collegeIdVerified: false,
    studentVerificationStatus: 'not_submitted',
  });
  const unverifiedDetailGate = resolveStudentActionGate({
    eligibility: unverifiedElig,
    action: 'details',
  });
  assert.equal(unverifiedDetailGate.blocked, true);
  assert.equal(unverifiedDetailGate.banner.title, 'Student Verification Needed');
  assert.equal(unverifiedDetailGate.banner.message, VERIFICATION_REMINDER_DESCRIPTION);
  assert.equal(unverifiedDetailGate.banner.ctaLabel, 'Verify Profile');
  assert.equal(unverifiedDetailGate.banner.href, '/verification');

  const pendingElig = deriveStudentEligibilityFromUser({
    role: 'student',
    collegeIdVerified: false,
    studentVerificationStatus: 'pending',
    pendingVerificationActionCount: 1,
  });
  // Pending student can still swipe (count < 5) but opening details keeps them on discovery with modal
  assert.equal(resolveStudentActionGate({ eligibility: pendingElig, action: 'accepted' }).blocked, false);
  const pendingDetailGate = resolveStudentActionGate({
    eligibility: pendingElig,
    action: 'details',
  });
  assert.equal(pendingDetailGate.blocked, true);
  assert.equal(pendingDetailGate.banner.href, '/verification');

  // 3. Verified non-expired student, company, admin, and guest retain detail navigation
  const verifiedElig = deriveStudentEligibilityFromUser({
    role: 'student',
    collegeIdVerified: true,
    studentVerificationStatus: 'approved',
    graduationYear: new Date().getFullYear() + 1,
    graduationYearVerified: true,
  });
  assert.equal(resolveStudentActionGate({ eligibility: verifiedElig, action: 'details' }).blocked, false);

  for (const role of ['company', 'admin']) {
    const elig = deriveStudentEligibilityFromUser({ role });
    assert.equal(resolveStudentActionGate({ eligibility: elig, action: 'details' }).blocked, false);
  }
  assert.equal(deriveStudentEligibilityFromUser(null), null);
  assert.equal(resolveStudentActionGate({ eligibility: null, action: 'details' }).blocked, false);

  // 4. Discovery page & InternshipCard wire detail click interception cleanly before router.push
  const discoverySource = await fs.readFile(
    new URL('../web/src/app/internships/page.jsx', import.meta.url),
    'utf-8'
  );
  const cardSource = await fs.readFile(
    new URL('../web/src/features/internships/InternshipCard.jsx', import.meta.url),
    'utf-8'
  );

  assert(cardSource.includes('if (typeof onOpenDetails === "function")'));
  assert(cardSource.includes('onOpenDetails(internship);'));

  assert(discoverySource.includes('const handleOpenInternshipDetails = (internship) =>'));
  assert(discoverySource.includes('if (guardStudentEligibilityAction("details")) return;'));
  assert(discoverySource.includes('onClick={handleDetailLinkClick}'));
  assert(discoverySource.includes('<StudentVerificationReminderModal'));
  assert(discoverySource.includes('VERIFICATION_REMINDER_DESCRIPTION'));
  assert(discoverySource.includes('onClose={() => setStudentAccessBanner(null)}'));
});

test('Multi-document verification: accepted combinations, invalid PDF+image mix, count/size limits, per-side retrieval, cleanup & UI/admin controls', async (t) => {
  const jpg1 = { name: 'front.jpg', type: 'image/jpeg', size: 1024 };
  const png2 = { name: 'back.png', type: 'image/png', size: 2048 };
  const webp3 = { name: 'extra.webp', type: 'image/webp', size: 1024 };
  const pdf1 = { name: 'both_sides.pdf', type: 'application/pdf', size: 3072 };
  const pdf2 = { name: 'second.pdf', type: 'application/pdf', size: 2048 };
  const bigImg = { name: 'huge.jpg', type: 'image/jpeg', size: 6 * 1024 * 1024 };

  // 1. UI multi-file validation & camera front/back flow
  const pdfCheck = validateStudentIdSelection([pdf1]);
  assert.equal(pdfCheck.valid, true);
  assert.equal(pdfCheck.mode, 'pdf');
  assert.equal(pdfCheck.items[0].side, 'combined');

  const singleImgCheck = validateStudentIdSelection([jpg1]);
  assert.equal(singleImgCheck.valid, true);
  assert.equal(singleImgCheck.mode, 'images');
  assert.equal(singleImgCheck.items[0].side, 'front');

  const twoImgsCheck = validateStudentIdSelection([jpg1, png2]);
  assert.equal(twoImgsCheck.valid, true);
  assert.equal(twoImgsCheck.items.map((i) => i.side).join(','), 'front,back');

  assert.equal(validateStudentIdSelection([pdf1, jpg1]).valid, false);
  assert.equal(validateStudentIdSelection([pdf1, pdf2]).valid, false);
  assert.equal(validateStudentIdSelection([jpg1, png2, webp3]).valid, false);
  assert.equal(validateStudentIdSelection([bigImg]).valid, false);

  const camFront = mergeStudentIdFileSelection([], [jpg1], { targetIndex: 0, imagesOnly: true });
  assert.equal(camFront.valid, true);
  assert.equal(camFront.files.length, 1);
  const camWithBack = mergeStudentIdFileSelection(camFront.files, [png2], { targetIndex: 1, imagesOnly: true });
  assert.equal(camWithBack.valid, true);
  assert.equal(camWithBack.files.length, 2);
  const camPdfRejected = mergeStudentIdFileSelection(camFront.files, [pdf1], { targetIndex: 1, imagesOnly: true });
  assert.equal(camPdfRejected.valid, false);

  // 2. Backend upload normalization & rejection rules
  const apiJpg = { originalname: 'front.jpg', mimetype: 'image/jpeg', size: 10, buffer: Buffer.from('jpg') };
  const apiPng = { originalname: 'back.png', mimetype: 'image/png', size: 10, buffer: Buffer.from('png') };
  const apiPdf = { originalname: 'id.pdf', mimetype: 'application/pdf', size: 10, buffer: Buffer.from('pdf') };

  const okApiTwo = extractAndValidateStudentIdUploads({ files: { files: [apiJpg, apiPng] } });
  assert.equal(okApiTwo.valid, true);
  assert.deepEqual(okApiTwo.items.map((i) => i.side), ['front', 'back']);

  const okApiLegacySingle = extractAndValidateStudentIdUploads({ file: apiPdf });
  assert.equal(okApiLegacySingle.valid, true);
  assert.equal(okApiLegacySingle.items[0].side, 'combined');

  const badMixed = extractAndValidateStudentIdUploads({ files: { files: [apiPdf, apiJpg] } });
  assert.equal(badMixed.valid, false);
  assert.equal(badMixed.statusCode, 400);

  const badCount = extractAndValidateStudentIdUploads({ files: { files: [apiJpg, apiPng, apiJpg] } });
  assert.equal(badCount.valid, false);
  assert.equal(badCount.statusCode, 400);

  // 3. End-to-end controller submit + per-side private retrieval + shared-ref safe cleanup
  const studentId = new mongoose.Types.ObjectId().toString();
  const otherId = new mongoose.Types.ObjectId().toString();
  const adminId = new mongoose.Types.ObjectId().toString();
  const reqId = new mongoose.Types.ObjectId().toString();

  const origUserFindById = User.findById;
  const origUserUpdate = User.findByIdAndUpdate;
  const origUserExists = User.exists;
  const origVerFindOne = VerificationRequest.findOne;
  const origVerCreate = VerificationRequest.create;
  const origVerFindById = VerificationRequest.findById;
  const origVerExists = VerificationRequest.exists;
  const origVerDeleteOne = VerificationRequest.deleteOne;
  const origUpload = storageService.uploadFile;
  const origDownload = storageService.downloadFile;
  const origCompensate = storageService.compensateFailedDbUpdate;
  const origDeleteSuperseded = storageService.deleteSupersededFile;
  const origIsConfigured = storageService.isConfigured;

  let storedRequest = null;
  let uploadSeq = 0;
  const compensatedIds = [];
  const deletedStorageIds = [];

  User.findById = async (id) =>
    String(id) === studentId
      ? { _id: studentId, role: 'student', college: 'IIT', branch: 'CSE', graduationYear: 2027, studentVerificationStatus: 'not_submitted' }
      : null;
  User.findByIdAndUpdate = async () => ({ _id: studentId });
  User.exists = async () => false;
  VerificationRequest.findOne = () => makeQueryChain(null);
  VerificationRequest.create = async (payload) => {
    storedRequest = { _id: reqId, ...payload };
    return storedRequest;
  };
  VerificationRequest.findById = () => makeQueryChain(storedRequest);
  storageService.uploadFile = async ({ originalName, mimeType }) => {
    uploadSeq += 1;
    return {
      fileId: `file-multi-${uploadSeq}`,
      url: `https://private.storage/file-multi-${uploadSeq}`,
      originalName,
      mimeType,
      sizeBytes: 128,
    };
  };
  storageService.downloadFile = async (fileId) => ({
    buffer: Buffer.from(`BUF:${fileId}`),
    mimeType: fileId.endsWith('2') ? 'image/png' : 'image/jpeg',
    fileName: `${fileId}.img`,
  });
  storageService.isConfigured = () => true;
  storageService.compensateFailedDbUpdate = async ({ fileId }) => {
    compensatedIds.push(fileId);
    return { deleted: true };
  };
  storageService.deleteSupersededFile = async ({ fileId }) => {
    deletedStorageIds.push(fileId);
    return { deleted: true };
  };
  VerificationRequest.deleteOne = async () => ({ deletedCount: 1 });

  t.after(() => {
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserUpdate;
    User.exists = origUserExists;
    VerificationRequest.findOne = origVerFindOne;
    VerificationRequest.create = origVerCreate;
    VerificationRequest.findById = origVerFindById;
    VerificationRequest.exists = origVerExists;
    VerificationRequest.deleteOne = origVerDeleteOne;
    storageService.uploadFile = origUpload;
    storageService.downloadFile = origDownload;
    storageService.compensateFailedDbUpdate = origCompensate;
    storageService.deleteSupersededFile = origDeleteSuperseded;
    storageService.isConfigured = origIsConfigured;
  });

  // Submit 2 images cleanly
  const submitRes = createMockRes();
  await verificationController.submit(
    {
      user: { id: studentId, role: 'student' },
      body: { institution: 'IIT', notes: 'Front and back attached' },
      files: { files: [apiJpg, apiPng] },
    },
    submitRes,
    (err) => { throw err; }
  );
  assert.equal(submitRes.statusCode, 201);
  assert.equal(submitRes.body.data.documents.length, 2);
  assert.equal(submitRes.body.data.documents[0].side, 'front');
  assert.equal(submitRes.body.data.documents[1].side, 'back');
  assert.equal(submitRes.body.data.documents[0].endpoint, `/api/verifications/${reqId}/document?index=0`);
  assert.equal(submitRes.body.data.documents[1].endpoint, `/api/verifications/${reqId}/document?index=1`);
  assert.equal(submitRes.body.data.docFileId, undefined);
  assert.equal(submitRes.body.data.docUrl, undefined);

  // Per-side private retrieval (owner & admin succeed, other student denied)
  const frontRes = createMockRes();
  await verificationController.getDocument(
    { params: { id: reqId }, query: { index: '0' }, user: { id: studentId, role: 'student' } },
    frontRes,
    (err) => { throw err; }
  );
  assert.equal(frontRes.statusCode, 200);
  assert.equal(frontRes.body.toString(), 'BUF:file-multi-1');

  const backRes = createMockRes();
  await verificationController.getDocument(
    { params: { id: reqId }, query: { index: '1' }, user: { id: adminId, role: 'admin' } },
    backRes,
    (err) => { throw err; }
  );
  assert.equal(backRes.statusCode, 200);
  assert.equal(backRes.body.toString(), 'BUF:file-multi-2');

  const outOfRangeRes = createMockRes();
  await verificationController.getDocument(
    { params: { id: reqId }, query: { index: '2' }, user: { id: adminId, role: 'admin' } },
    outOfRangeRes,
    (err) => { throw err; }
  );
  assert.equal(outOfRangeRes.statusCode, 404);

  const outsiderRes = createMockRes();
  await verificationController.getDocument(
    { params: { id: reqId }, query: { index: '1' }, user: { id: otherId, role: 'student' } },
    outsiderRes,
    (err) => { throw err; }
  );
  assert.equal(outsiderRes.statusCode, 403);

  // Backward compatibility: single legacy doc without documents[] array still serializes cleanly
  const legacySanitized = sanitizeVerificationRequest(
    {
      _id: reqId,
      user: studentId,
      role: 'student',
      type: 'College ID Document',
      docName: 'legacy.pdf',
      docMimeType: 'application/pdf',
      docFileId: 'legacy-file-1',
      status: 'pending',
    },
    { viewerRole: 'admin' }
  );
  assert.equal(legacySanitized.documents.length, 1);
  assert.equal(legacySanitized.documents[0].side, 'combined');
  assert.equal(legacySanitized.documents[0].docFileId, undefined);

  // Retention delete deletes unreferenced files and preserves shared files referenced by another request
  storedRequest.status = 'rejected';
  VerificationRequest.exists = async (query) => {
    const fileId = query?.$or?.[0]?.docFileId;
    return fileId === 'file-multi-2'; // simulate back file still referenced by another request
  };
  const delRes = createMockRes();
  await verificationController.permanentDelete(
    { params: { id: reqId }, user: { id: adminId, role: 'admin' } },
    delRes,
    (err) => { throw err; }
  );
  assert.equal(delRes.statusCode, 200);
  assert.deepEqual(deletedStorageIds, ['file-multi-1']);

  // DB failure compensates ALL uploaded files cleanly
  VerificationRequest.create = async () => {
    throw new Error('Simulated DB failure');
  };
  await assert.rejects(
    () =>
      verificationController.submit(
        {
          user: { id: studentId, role: 'student' },
          body: { institution: 'IIT' },
          files: { files: [apiJpg, apiPng] },
        },
        createMockRes(),
        (err) => { throw err; }
      ),
    /Simulated DB failure/
  );
  assert.equal(compensatedIds.length, 2);

  // 4. Student Verification Centre & Admin Review UI contracts
  const verificationPageSource = await fs.readFile(
    new URL('../web/src/app/verification/page.jsx', import.meta.url),
    'utf-8'
  );
  const adminPageSource = await fs.readFile(
    new URL('../web/src/app/admin/verifications/page.jsx', import.meta.url),
    'utf-8'
  );

  assert(verificationPageSource.includes('Additional Note (Optional)'));
  assert(verificationPageSource.includes('Optional note for the verification team.'));
  assert(!verificationPageSource.includes('Notes for Reviewer'));
  assert(verificationPageSource.includes('Upload ID'));
  assert(verificationPageSource.includes('Upload file'));
  assert(verificationPageSource.includes('Use camera'));
  assert(verificationPageSource.includes('Add back of ID (Optional)'));
  assert(verificationPageSource.includes('mergeStudentIdFileSelection'));
  assert(verificationPageSource.includes('validateStudentIdSelection'));

  assert(adminPageSource.includes('admin-doc-tab-${doc.side}-${idx}'));
  assert(adminPageSource.includes('fetchDocumentBlob(selectedVer.id, docIdx)'));
});

test('Student status card: omits ID preview buttons, shows non-empty submitted details, and surfaces latest admin message across pending & rejected states', async (t) => {
  // 1. Submitted metadata extraction omits empty fields cleanly
  assert.deepEqual(
    getSubmittedVerificationDetails({
      institution: 'CET Trivandrum',
      department: '  ',
      graduationYear: 2027,
      notes: '',
    }),
    [
      { key: 'institution', label: 'College / University', value: 'CET Trivandrum' },
      { key: 'graduationYear', label: 'Graduation Year', value: '2027', isGradYear: true },
    ]
  );

  assert.deepEqual(
    getSubmittedVerificationDetails({
      institution: 'NIT Calicut',
      department: 'Computer Science',
      confirmedGraduationYear: 2028,
      notes: 'Front & back attached',
    }),
    [
      { key: 'institution', label: 'College / University', value: 'NIT Calicut' },
      { key: 'department', label: 'Department / Branch', value: 'Computer Science' },
      { key: 'graduationYear', label: 'Graduation Year', value: '2028', isGradYear: true },
      { key: 'notes', label: 'Additional Note', value: 'Front & back attached' },
    ]
  );

  // 2. Latest admin message resolves from message_sent audit entries or direct fields for pending/rejected
  const t1 = '2026-12-10T10:00:00.000Z';
  const t2 = '2026-12-11T12:00:00.000Z';
  const pendingReqWithMsg = {
    _id: new mongoose.Types.ObjectId().toString(),
    user: 'stu-1',
    role: 'student',
    type: 'College ID Document',
    status: 'pending',
    docFileId: 'private-id-secret',
    docUrl: 'https://private.storage/secret',
    institution: 'CET',
    auditHistory: [
      { action: 'submitted', note: 'Student submitted verification request', timestamp: t1 },
      { action: 'message_sent', actorRole: 'admin', note: 'Checking registrar confirmation.', timestamp: t1 },
      { action: 'message_sent', actorRole: 'admin', note: 'Please upload a clearer photo of the back.', timestamp: t2 },
    ],
  };

  assert.deepEqual(extractLatestAdminMessageFromRequest(pendingReqWithMsg), {
    message: 'Please upload a clearer photo of the back.',
    timestamp: t2,
  });

  const sanitizedPending = sanitizeVerificationRequest(pendingReqWithMsg, { viewerRole: 'student' });
  assert.deepEqual(sanitizedPending.latestAdminMessage, {
    message: 'Please upload a clearer photo of the back.',
    timestamp: t2,
  });
  assert.equal(sanitizedPending.docFileId, undefined);
  assert.equal(sanitizedPending.docUrl, undefined);

  assert.deepEqual(getLatestAdminVerificationMessage(sanitizedPending), {
    message: 'Please upload a clearer photo of the back.',
    timestamp: t2,
  });

  // 3. getMyStatus surfaces admin message in both pending & rejected states (plus Notification fallback) without leaking private ID fields
  const stuId = new mongoose.Types.ObjectId().toString();
  const reqId = new mongoose.Types.ObjectId().toString();
  const origUserFindById = User.findById;
  const origVerFind = VerificationRequest.find;
  const origNotifFindOne = Notification.findOne;

  let activeReq = {
    _id: reqId,
    user: stuId,
    role: 'student',
    type: 'College ID Document',
    institution: 'NIT Surathkal',
    department: 'ECE',
    graduationYear: 2027,
    notes: 'Expires 2027',
    status: 'pending',
    docFileId: 'secret-storage-id-99',
    docUrl: 'https://private.storage/secret-99',
    createdAt: new Date('2026-12-10T09:00:00.000Z'),
    auditHistory: [
      {
        action: 'message_sent',
        actorRole: 'admin',
        note: 'Pending manual check with college office.',
        timestamp: new Date('2026-12-11T09:00:00.000Z'),
      },
    ],
  };
  let activeNotif = null;

  User.findById = async () => ({
    _id: stuId,
    role: 'student',
    emailVerified: true,
    phone: '+91 9876543210',
    graduationYear: 2027,
    studentVerificationStatus: activeReq.status,
    collegeIdVerified: activeReq.status === 'approved',
  });
  VerificationRequest.find = () => makeQueryChain([activeReq]);
  Notification.findOne = () => makeQueryChain(activeNotif);

  t.after(() => {
    User.findById = origUserFindById;
    VerificationRequest.find = origVerFind;
    Notification.findOne = origNotifFindOne;
  });

  const pendingStatusRes = createMockRes();
  await verificationController.getMyStatus({ user: { id: stuId, role: 'student' } }, pendingStatusRes, (err) => {
    throw err;
  });
  assert.equal(pendingStatusRes.statusCode, 200);
  assert.equal(pendingStatusRes.body.data.status, 'pending');
  assert.equal(
    pendingStatusRes.body.data.latestAdminMessage.message,
    'Pending manual check with college office.'
  );
  assert.equal(pendingStatusRes.body.data.latestRequest.docFileId, undefined);
  assert.equal(pendingStatusRes.body.data.latestRequest.docUrl, undefined);

  // Rejected state + Notification fallback when auditHistory has no message_sent
  activeReq = {
    ...activeReq,
    status: 'rejected',
    rejectionReason: 'Photo is blurry around roll number.',
    auditHistory: [],
  };
  activeNotif = {
    type: 'verification',
    desc: 'Please re-upload an uncropped photo showing your roll number.',
    createdAt: new Date('2026-12-11T15:00:00.000Z'),
  };

  const rejectedStatusRes = createMockRes();
  await verificationController.getMyStatus({ user: { id: stuId, role: 'student' } }, rejectedStatusRes, (err) => {
    throw err;
  });
  assert.equal(rejectedStatusRes.statusCode, 200);
  assert.equal(rejectedStatusRes.body.data.status, 'rejected');
  assert.equal(
    rejectedStatusRes.body.data.latestAdminMessage.message,
    'Please re-upload an uncropped photo showing your roll number.'
  );
  assert.equal(
    rejectedStatusRes.body.data.latestRequest.rejectionReason,
    '',
    'Internal rejectionReason must stay admin-only and never leak to student endpoints'
  );
  assert.equal(rejectedStatusRes.body.data.latestRequest.docFileId, undefined);
  assert.equal(rejectedStatusRes.body.data.latestRequest.docUrl, undefined);

  // 4. Student status card UI removes preview buttons and displays submitted metadata + admin message
  const verificationPageSource = await fs.readFile(
    new URL('../web/src/app/verification/page.jsx', import.meta.url),
    'utf-8'
  );
  const statusCardStart = verificationPageSource.indexOf('data-testid="student-verification-status-card"');
  const submissionFormStart = verificationPageSource.indexOf('{/* Submission / Resubmission Form */}');
  assert(statusCardStart !== -1 && submissionFormStart > statusCardStart);
  const statusCardSlice = verificationPageSource.slice(statusCardStart, submissionFormStart);

  assert(!statusCardSlice.includes('Preview submitted ID'));
  assert(!statusCardSlice.includes('Preview Front'));
  assert(!statusCardSlice.includes('Preview Back'));
  assert(!statusCardSlice.includes('fetchDocumentBlob'));
  assert(!verificationPageSource.includes('handleInspectOwnDocument'));
  assert(statusCardSlice.includes('data-testid="submitted-verification-details"'));
  assert(statusCardSlice.includes('data-testid="verification-admin-message"'));
  assert(statusCardSlice.includes('Message from the verification team'));
  assert(statusCardSlice.includes('role="alert"'));
});

test('Roll number optional submission, Hold/Reject dialog validation, admin-only internal notes & staged saving', async (t) => {
  // 1. Optional collegeIdCode appears in submitted details only when non-empty
  assert.deepEqual(
    getSubmittedVerificationDetails({
      institution: 'MIT',
      department: 'CSE',
      collegeIdCode: '  ',
      graduationYear: 2027,
    }),
    [
      { key: 'institution', label: 'College / University', value: 'MIT' },
      { key: 'department', label: 'Department / Branch', value: 'CSE' },
      { key: 'graduationYear', label: 'Graduation Year', value: '2027', isGradYear: true },
    ]
  );

  assert.deepEqual(
    getSubmittedVerificationDetails({
      institution: 'MIT',
      collegeIdCode: 'ROLL-2027-042',
    }),
    [
      { key: 'institution', label: 'College / University', value: 'MIT' },
      { key: 'collegeIdCode', label: 'College ID Roll Number / Code', value: 'ROLL-2027-042' },
    ]
  );

  // 2. Hold/Reject confirmation dialog validation rules
  assert.equal(
    validateAdminActionDialog({ action: 'on_hold', studentMessage: '', internalNote: '   ' }).valid,
    false,
    'Hold must require an Internal Admin Note'
  );
  assert.equal(
    validateAdminActionDialog({
      action: 'on_hold',
      studentMessage: '   ',
      internalNote: 'Verify college stamp against roster',
    }).valid,
    true,
    'Hold must allow blank student-facing Message to Student'
  );
  assert.equal(
    validateAdminActionDialog({
      action: 'rejected',
      studentMessage: '',
      internalNote: 'Name mismatch on back',
    }).valid,
    false,
    'Reject must require student-facing Message to Student'
  );
  assert.equal(
    validateAdminActionDialog({
      action: 'rejected',
      studentMessage: 'Back side photo is missing.',
      internalNote: '',
    }).valid,
    false,
    'Reject must require Internal Admin Note'
  );
  assert.equal(
    validateAdminActionDialog({
      action: 'rejected',
      studentMessage: 'Please upload a clearer photo of your ID.',
      internalNote: 'Blurry DOB and hologram check failed',
    }).valid,
    true
  );

  // 3. End-to-end backend: optional collegeIdCode on submit & internalNote isolation vs studentMessage delivery
  const stuId = new mongoose.Types.ObjectId().toString();
  const reqId = new mongoose.Types.ObjectId().toString();
  const adminId = new mongoose.Types.ObjectId().toString();

  const origUserFindById = User.findById;
  const origUserUpdate = User.findByIdAndUpdate;
  const origVerFindOne = VerificationRequest.findOne;
  const origVerCreate = VerificationRequest.create;
  const origVerFind = VerificationRequest.find;
  const origVerUpdate = VerificationRequest.findByIdAndUpdate;
  const origNotifCreate = Notification.create;
  const origUpload = storageService.uploadFile;

  const createdPayloads = [];
  const notifications = [];
  let savedReqDoc = null;

  User.findById = async () => ({
    _id: stuId,
    role: 'student',
    college: 'NIT',
    branch: 'CSE',
    graduationYear: 2027,
    studentVerificationStatus: 'not_submitted',
  });
  User.findByIdAndUpdate = async () => ({ _id: stuId });
  VerificationRequest.findOne = () => makeQueryChain(null);
  VerificationRequest.create = async (payload) => {
    createdPayloads.push(payload);
    savedReqDoc = { _id: reqId, ...payload };
    return savedReqDoc;
  };
  storageService.uploadFile = async ({ originalName, mimeType }) => ({
    fileId: 'file-roll-1',
    url: 'https://private.storage/roll-1',
    originalName,
    mimeType,
    sizeBytes: 512,
  });

  t.after(() => {
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserUpdate;
    VerificationRequest.findOne = origVerFindOne;
    VerificationRequest.create = origVerCreate;
    VerificationRequest.find = origVerFind;
    VerificationRequest.findByIdAndUpdate = origVerUpdate;
    Notification.create = origNotifCreate;
    storageService.uploadFile = origUpload;
  });

  // Blank roll number allowed cleanly without blocking submission
  const blankRollRes = createMockRes();
  await verificationController.submit(
    {
      user: { id: stuId, role: 'student' },
      body: { institution: 'NIT', collegeIdCode: '   ' },
      files: {
        files: [{ originalname: 'id.jpg', mimetype: 'image/jpeg', size: 512, buffer: Buffer.from('jpg') }],
      },
    },
    blankRollRes,
    (err) => { throw err; }
  );
  assert.equal(blankRollRes.statusCode, 201);
  assert.equal(blankRollRes.body.data.collegeIdCode, '');

  // Populated roll number stored & returned
  const rollRes = createMockRes();
  await verificationController.submit(
    {
      user: { id: stuId, role: 'student' },
      body: { institution: 'NIT', collegeIdCode: 'NIT-2027-CS-88' },
      files: {
        files: [{ originalname: 'id2.jpg', mimetype: 'image/jpeg', size: 512, buffer: Buffer.from('jpg') }],
      },
    },
    rollRes,
    (err) => { throw err; }
  );
  assert.equal(rollRes.statusCode, 201);
  assert.equal(createdPayloads[1].collegeIdCode, 'NIT-2027-CS-88');
  assert.equal(rollRes.body.data.collegeIdCode, 'NIT-2027-CS-88');

  // Batch Hold with blank student message & internalNote keeps internal note private from Notification
  VerificationRequest.find = () =>
    makeQueryChain([
      {
        _id: reqId,
        role: 'student',
        status: 'pending',
        graduationYear: 2027,
        collegeIdCode: 'NIT-2027-CS-88',
        user: { _id: stuId, name: 'Test Student', role: 'student', graduationYear: 2027 },
      },
    ]);
  let lastBatchUpdate = null;
  VerificationRequest.findByIdAndUpdate = (id, update) => {
    lastBatchUpdate = update;
    return makeQueryChain({
      _id: id,
      role: 'student',
      status: update.$set.status,
      graduationYear: 2027,
      collegeIdCode: 'NIT-2027-CS-88',
      holdReason: update.$set.holdReason || '',
      rejectionReason: update.$set.rejectionReason || '',
      latestAdminMessage: update.$set.latestAdminMessage || '',
      auditHistory: update.$push?.auditHistory?.$each || [],
      docFileId: 'file-roll-1',
      docUrl: 'https://private.storage/roll-1',
      user: { _id: stuId, name: 'Test Student', role: 'student', collegeId: 'NIT-2027-CS-88' },
    });
  };
  Notification.create = async (payload) => {
    notifications.push(payload);
    return payload;
  };

  const holdBatchRes = createMockRes();
  await adminController.batchReviewVerifications(
    {
      user: { id: adminId, role: 'admin' },
      body: {
        decisions: [
          {
            id: reqId,
            status: 'on_hold',
            internalNote: 'CONFIDENTIAL_ADMIN_HOLD_CHECK',
            message: '',
          },
        ],
      },
    },
    holdBatchRes,
    (err) => { throw err; }
  );
  assert.equal(holdBatchRes.statusCode, 200);
  assert.equal(lastBatchUpdate.$set.holdReason, 'CONFIDENTIAL_ADMIN_HOLD_CHECK');
  // Student notification uses generic hold message and does NOT contain CONFIDENTIAL_ADMIN_HOLD_CHECK
  assert.equal(notifications.length, 1);
  assert(!notifications[0].desc.includes('CONFIDENTIAL_ADMIN_HOLD_CHECK'));

  // Student-sanitized payload hides holdReason, internalNote, docUrl, docFileId while admin sees internalNote & holdReason
  const heldDocSnapshot = {
    _id: reqId,
    role: 'student',
    type: 'College ID Document',
    status: 'on_hold',
    collegeIdCode: 'NIT-2027-CS-88',
    holdReason: 'CONFIDENTIAL_ADMIN_HOLD_CHECK',
    rejectionReason: 'CONFIDENTIAL_ADMIN_REJECT_CHECK',
    docFileId: 'file-roll-1',
    docUrl: 'https://private.storage/roll-1',
    auditHistory: [
      {
        action: 'on_hold',
        actorRole: 'admin',
        note: 'CONFIDENTIAL_ADMIN_HOLD_CHECK',
        internalNote: 'CONFIDENTIAL_ADMIN_HOLD_CHECK',
        isInternal: true,
      },
      {
        action: 'message_sent',
        actorRole: 'admin',
        note: 'Public verification team message.',
        isInternal: false,
      },
    ],
  };

  const studentView = sanitizeVerificationRequest(heldDocSnapshot, { viewerRole: 'student' });
  assert.equal(studentView.collegeIdCode, 'NIT-2027-CS-88');
  assert.equal(studentView.holdReason, '');
  assert.equal(studentView.rejectionReason, '');
  assert.equal(studentView.latestInternalNote, '');
  assert.equal(studentView.docFileId, undefined);
  assert.equal(studentView.docUrl, undefined);
  assert.equal(studentView.auditHistory[0].internalNote, undefined);
  assert(!studentView.auditHistory[0].note.includes('CONFIDENTIAL_ADMIN_HOLD_CHECK'));
  assert.equal(studentView.latestAdminMessage.message, 'Public verification team message.');

  const adminView = sanitizeVerificationRequest(heldDocSnapshot, { viewerRole: 'admin' });
  assert.equal(adminView.holdReason, 'CONFIDENTIAL_ADMIN_HOLD_CHECK');
  assert.equal(adminView.latestInternalNote, 'CONFIDENTIAL_ADMIN_HOLD_CHECK');
  assert.equal(adminView.docFileId, undefined);
  assert.equal(adminView.docUrl, undefined);

  // Batch reject rejects without BOTH message and internalNote
  const failRejectMissingMsgRes = createMockRes();
  await adminController.batchReviewVerifications(
    {
      user: { id: adminId, role: 'admin' },
      body: {
        decisions: [{ id: reqId, status: 'rejected', internalNote: 'Admin only note', message: '  ' }],
      },
    },
    failRejectMissingMsgRes,
    () => {}
  );
  assert.equal(failRejectMissingMsgRes.statusCode, 400);

  // 4. Student form & Admin review UI contracts
  const verificationPageSource = await fs.readFile(
    new URL('../web/src/app/verification/page.jsx', import.meta.url),
    'utf-8'
  );
  const adminPageSource = await fs.readFile(
    new URL('../web/src/app/admin/verifications/page.jsx', import.meta.url),
    'utf-8'
  );

  assert(verificationPageSource.includes('College ID Roll Number / Code (Optional)'));
  assert(verificationPageSource.includes('formData.append("collegeIdCode", collegeIdCode.trim())'));

  assert(!adminPageSource.includes('Hold Reason / Rejection Note'));
  assert(adminPageSource.includes('College ID Roll Number / Code:'));
  assert(adminPageSource.includes('data-testid="review-message-to-student"'));
  assert(adminPageSource.includes('disabled={(isStudent && parsedGradYear === null) || !effective.message.trim()}'));
  assert(adminPageSource.includes('data-testid="hold-reject-confirm-dialog"'));
  assert(adminPageSource.includes('data-testid="dialog-student-message"'));
  assert(adminPageSource.includes('data-testid="dialog-internal-note"'));
  assert(adminPageSource.includes('Confirm Hold'));
  assert(adminPageSource.includes('Confirm Reject / Changes'));
  assert(adminPageSource.includes('data-testid="sticky-save-approve-bar"'));
});

test('Post-login Skip/Accept prompt and unverified student browsing, saved-list, and chat restrictions', async (t) => {
  // 1. Policy capabilities across statuses (backend + frontend derivation)
  const unverifiedStudent = {
    _id: 'stu-unv-1',
    role: 'student',
    collegeIdVerified: false,
    studentVerificationStatus: 'not_submitted',
  };
  const pendingStudent = {
    _id: 'stu-pen-1',
    role: 'student',
    collegeIdVerified: false,
    studentVerificationStatus: 'pending',
  };
  const legacyVerifiedStudent = {
    _id: 'stu-ver-legacy',
    role: 'student',
    collegeIdVerified: true,
    graduationYear: new Date().getFullYear() + 1,
  };
  const expiredStudent = {
    _id: 'stu-exp-1',
    role: 'student',
    collegeIdVerified: true,
    studentVerificationStatus: 'approved',
    graduationYear: 2020,
    graduationYearVerified: true,
  };
  const companyAccount = { _id: 'comp-1', role: 'company' };

  for (const restricted of [unverifiedStudent, pendingStudent]) {
    const apiElig = evaluateStudentEligibility(restricted);
    const webElig = deriveStudentEligibilityFromUser(restricted);
    assert.equal(apiElig.canBrowseListings, true);
    assert.equal(apiElig.canSwipeDiscover, true);
    assert.equal(apiElig.canSaveInternships, false);
    assert.equal(apiElig.canOpenDetails, false);
    assert.equal(apiElig.canViewSavedInternships, false);
    assert.equal(apiElig.canUseChats, false);

    assert.equal(webElig.canSwipeDiscover, true);
    assert.equal(webElig.canSaveInternships, false);
    assert.equal(webElig.canOpenDetails, false);
    assert.equal(webElig.canViewSavedInternships, false);
    assert.equal(webElig.canUseChats, false);

    assert.equal(resolveStudentActionGate({ eligibility: webElig, action: 'accepted' }).blocked, false);
    assert.equal(resolveStudentActionGate({ eligibility: webElig, action: 'rejected' }).blocked, false);
    assert.equal(resolveStudentActionGate({ eligibility: webElig, action: 'saved' }).blocked, true);
    assert.equal(resolveStudentActionGate({ eligibility: webElig, action: 'details' }).blocked, true);
  }

  {
    const apiElig = evaluateStudentEligibility(expiredStudent);
    const webElig = deriveStudentEligibilityFromUser(expiredStudent);
    assert.equal(apiElig.canSaveInternships, false);
    assert.equal(apiElig.canOpenDetails, false);
    assert.equal(apiElig.canViewSavedInternships, false);
    assert.equal(apiElig.canUseChats, false);
    assert.equal(webElig.canSaveInternships, false);
    assert.equal(webElig.canOpenDetails, false);
    assert.equal(webElig.canViewSavedInternships, false);
    assert.equal(webElig.canUseChats, false);
  }

  for (const allowed of [legacyVerifiedStudent, companyAccount]) {
    const apiElig = evaluateStudentEligibility(allowed);
    const webElig = deriveStudentEligibilityFromUser(allowed);
    assert.equal(apiElig.canBrowseListings, true);
    assert.equal(apiElig.canSaveInternships, true);
    assert.equal(apiElig.canOpenDetails, true);
    assert.equal(apiElig.canViewSavedInternships, true);
    assert.equal(apiElig.canUseChats, true);

    assert.equal(webElig.canSaveInternships, true);
    assert.equal(webElig.canOpenDetails, true);
    assert.equal(webElig.canViewSavedInternships, true);
    assert.equal(webElig.canUseChats, true);
  }

  // 2. Backend controller & middleware enforcement for saved internships + chats
  const origUserFindById = User.findById;
  const origGetMyBookmarks = bookmarkService.getMyBookmarks;
  const origActionFind = InternshipAction.find;

  const usersById = new Map([
    [unverifiedStudent._id, unverifiedStudent],
    [pendingStudent._id, pendingStudent],
    [legacyVerifiedStudent._id, legacyVerifiedStudent],
    [expiredStudent._id, expiredStudent],
  ]);

  User.findById = (id) => makeQueryChain(usersById.get(String(id)) || null);
  bookmarkService.getMyBookmarks = async () => [{ _id: 'bm-1', role: 'Frontend Intern' }];
  InternshipAction.find = () =>
    makeQueryChain([
      { _id: 'act-saved', decision: null, saved: true, internship: { _id: 'i1', role: 'SavedOnly' } },
      { _id: 'act-acc', decision: 'accepted', saved: true, internship: { _id: 'i2', role: 'AcceptedToo' } },
    ]);

  t.after(() => {
    User.findById = origUserFindById;
    bookmarkService.getMyBookmarks = origGetMyBookmarks;
    InternshipAction.find = origActionFind;
  });

  // Unverified / pending / expired students are blocked (403) from viewing internship bookmarks
  for (const restricted of [unverifiedStudent, pendingStudent, expiredStudent]) {
    const res = createMockRes();
    await bookmarkController.getMyBookmarks(
      { user: { id: restricted._id, role: 'student' }, query: { type: 'internship' } },
      res,
      (err) => { throw err; }
    );
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.success, false);
  }

  // Verified student & company receive bookmarks (200)
  for (const allowed of [legacyVerifiedStudent, companyAccount]) {
    const res = createMockRes();
    await bookmarkController.getMyBookmarks(
      { user: { id: allowed._id, role: allowed.role }, query: { type: 'internship' } },
      res,
      (err) => { throw err; }
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.length, 1);
  }

  // Unverified student requesting saved actions directly (?tab=saved) gets 403;
  // general browsing my-actions redacts saved internships
  const savedTabRes = createMockRes();
  await getMyInternshipActions(
    { user: { id: unverifiedStudent._id, role: 'student' }, query: { tab: 'saved' } },
    savedTabRes,
    (err) => { throw err; }
  );
  assert.equal(savedTabRes.statusCode, 403);
  assert.equal(savedTabRes.body.code, 'VERIFICATION_REQUIRED');

  const browseActionsRes = createMockRes();
  await getMyInternshipActions(
    { user: { id: unverifiedStudent._id, role: 'student' }, query: {} },
    browseActionsRes,
    (err) => { throw err; }
  );
  assert.equal(browseActionsRes.statusCode, 200);
  assert.equal(browseActionsRes.body.data.length, 1);
  assert.equal(browseActionsRes.body.data[0].saved, false);

  const verifiedActionsRes = createMockRes();
  await getMyInternshipActions(
    { user: { id: legacyVerifiedStudent._id, role: 'student' }, query: { tab: 'saved' } },
    verifiedActionsRes,
    (err) => { throw err; }
  );
  assert.equal(verifiedActionsRes.statusCode, 200);
  assert.equal(verifiedActionsRes.body.data.length, 2);

  // Chat middleware blocks unverified, pending, and expired students (403) and allows verified & non-students
  for (const [restricted, expectedCode] of [
    [unverifiedStudent, 'VERIFICATION_REQUIRED'],
    [pendingStudent, 'VERIFICATION_REQUIRED'],
    [expiredStudent, 'GRADUATION_EXPIRED'],
  ]) {
    const res = createMockRes();
    let nextCalled = false;
    await requireVerifiedStudentChatAccess(
      { user: { id: restricted._id, role: 'student' } },
      res,
      () => { nextCalled = true; }
    );
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, expectedCode);
  }

  for (const allowed of [legacyVerifiedStudent, companyAccount, { _id: 'adm-1', role: 'admin' }]) {
    const res = createMockRes();
    let nextCalled = false;
    await requireVerifiedStudentChatAccess(
      { user: { id: allowed._id, role: allowed.role } },
      res,
      () => { nextCalled = true; }
    );
    assert.equal(nextCalled, true);
  }

  // 3. Route wiring & Frontend UI contracts for Skip/Accept + restrictions
  const [
    chatRoutesSource,
    modalSource,
    headerSource,
    internshipsSource,
    savedViewSource,
    savedPageSource,
    chatsSource,
  ] = await Promise.all([
    fs.readFile(new URL('../api/src/routes/chatRoutes.js', import.meta.url), 'utf-8'),
    fs.readFile(new URL('../web/src/components/StudentVerificationReminderModal.jsx', import.meta.url), 'utf-8'),
    fs.readFile(new URL('../web/src/components/DashboardHeader.jsx', import.meta.url), 'utf-8'),
    fs.readFile(new URL('../web/src/app/internships/page.jsx', import.meta.url), 'utf-8'),
    fs.readFile(new URL('../web/src/features/internships/SavedInternshipsView.jsx', import.meta.url), 'utf-8'),
    fs.readFile(new URL('../web/src/app/student/saved/page.jsx', import.meta.url), 'utf-8'),
    fs.readFile(new URL('../web/src/app/student/chats/page.jsx', import.meta.url), 'utf-8'),
  ]);

  assert(chatRoutesSource.includes("router.use(authMiddleware, requireActiveRole('student','company'), requireVerifiedStudentChatAccess)"));

  assert(!modalSource.includes('verification-reminder-skip-btn'));
  assert(!modalSource.includes('secondaryLabel'));
  assert(modalSource.includes('aria-label="Close verification reminder"'));
  assert(modalSource.includes('ctaLabel = "Verify Profile"'));
  assert(modalSource.includes('id="verification-reminder-cta"'));

  assert(!headerSource.includes('ctaLabel="Accept"'));
  assert(!headerSource.includes('secondaryLabel="Skip"'));
  assert(!headerSource.includes('header-verify-profile-link'));
  assert(headerSource.includes('href="/student/saved"'));
  assert(!headerSource.includes('/student/internships?tab=saved'));

  assert(internshipsSource.includes('data-testid="unverified-browsing-banner"'));
  assert(internshipsSource.includes('Verify your profile to get access to all student features.'));
  assert(internshipsSource.includes('SavedInternshipsView'));
  assert(internshipsSource.includes('router.replace("/student/saved")'));
  assert(internshipsSource.includes('guardStudentEligibilityAction("details")'));

  assert(savedViewSource.includes('data-testid="saved-internships-verification-gate"'));
  assert(savedPageSource.includes('/internship-actions/my-actions?tab=saved'));
  assert(savedPageSource.includes('resolveSavedPageAccess'));

  assert(chatsSource.includes('apiRequest("/chats/conversations", "GET")'));
  assert(chatsSource.includes('studentEligibility?.canUseChats'));
  assert(!chatsSource.includes('studentEligibility.canUseChats'));
  assert.equal(deriveStudentEligibilityFromUser(null), null);
  assert(chatsSource.includes('data-testid="student-chats-verification-gate"'));
  assert(chatsSource.includes('href="/verification"'));
  assert(chatsSource.includes('href="/student/internships"'));
});

test('Saved internships header navigation, /student/saved access guard, and saved list filtering', async () => {
  // 1. Access guard handles unresolved auth, guests, non-students, unverified/expired students, server 403, and verified students
  assert.equal(resolveSavedPageAccess({ authResolved: false }).status, 'checking');

  const guestAccess = resolveSavedPageAccess({
    authResolved: true,
    hasSession: false,
    user: null,
  });
  assert.equal(guestAccess.status, 'redirect_login');
  assert.equal(guestAccess.redirectTo, '/login');

  const companyAccess = resolveSavedPageAccess({
    authResolved: true,
    hasSession: true,
    user: { _id: 'c1', role: 'company' },
  });
  assert.equal(companyAccess.status, 'redirect_role');
  assert.equal(companyAccess.role, 'company');

  for (const status of ['not_submitted', 'pending', 'on_hold', 'rejected']) {
    const blocked = resolveSavedPageAccess({
      authResolved: true,
      hasSession: true,
      user: { _id: 's1', role: 'student', collegeIdVerified: false, studentVerificationStatus: status },
    });
    assert.equal(blocked.status, 'blocked');
    assert.equal(blocked.expired, false);
  }

  const expiredAccess = resolveSavedPageAccess({
    authResolved: true,
    hasSession: true,
    user: {
      _id: 's2',
      role: 'student',
      collegeIdVerified: true,
      studentVerificationStatus: 'approved',
      graduationYear: 2020,
      graduationYearVerified: true,
    },
  });
  assert.equal(expiredAccess.status, 'blocked');
  assert.equal(expiredAccess.expired, true);

  // Server 403 gateError blocks access even if local cached user appeared verified
  const serverBlocked = resolveSavedPageAccess({
    authResolved: true,
    hasSession: true,
    user: { _id: 's3', role: 'student', collegeIdVerified: true, studentVerificationStatus: 'approved' },
    gateError: { code: 'VERIFICATION_REQUIRED', message: 'Verification required' },
  });
  assert.equal(serverBlocked.status, 'blocked');

  const verifiedUser = {
    _id: 's4',
    role: 'student',
    collegeIdVerified: true,
    studentVerificationStatus: 'approved',
    graduationYear: new Date().getFullYear() + 1,
    graduationYearVerified: true,
  };
  const verifiedAccess = resolveSavedPageAccess({
    authResolved: true,
    hasSession: true,
    user: verifiedUser,
  });
  assert.equal(verifiedAccess.status, 'allowed');

  // 2. Saved action filtering omits unsaved/null items and filters by role, company, or skill
  const sampleActions = [
    {
      _id: 'a1',
      saved: true,
      decision: 'accepted',
      internship: { _id: 'i1', role: 'Frontend Intern', company: 'Northstar Labs', skills: ['React', 'TypeScript'] },
    },
    {
      _id: 'a2',
      saved: false,
      decision: 'accepted',
      internship: { _id: 'i2', role: 'Backend Intern', company: 'CloudForge', skills: ['Node.js'] },
    },
    {
      _id: 'a3',
      saved: true,
      decision: null,
      internship: null,
    },
    {
      _id: 'a4',
      saved: true,
      decision: null,
      internship: { _id: 'i4', role: 'ML Research Intern', company: 'SignalGrid', skills: ['Python', 'PyTorch'] },
    },
  ];

  assert.equal(filterSavedInternshipActions(sampleActions).length, 2);
  assert.equal(filterSavedInternshipActions(sampleActions, 'northstar').length, 1);
  assert.equal(filterSavedInternshipActions(sampleActions, 'pytorch')[0].internship._id, 'i4');
});
