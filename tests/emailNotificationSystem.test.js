import test from 'node:test';
import assert from 'node:assert/strict';

import {
  setResendClient,
  clearEmailIdempotencyCache,
  sendEmail,
  validateEmailConfig,
} from '../api/src/emails/email.service.js';
import {
  renderEmailTemplate,
  clearTemplateCache,
} from '../api/src/emails/email.template.js';
import {
  EMAIL_BRAND,
  EMAIL_SUBJECTS,
  EMAIL_TEMPLATES,
} from '../api/src/emails/email.constants.js';
import {
  normalizeRoleForNotification,
  classifyRoleChange,
} from '../api/src/emails/roleNormalization.js';
import { applicationController } from '../api/src/controllers/applicationController.js';
import { adminController } from '../api/src/controllers/adminController.js';
import { userService } from '../api/src/services/userService.js';
import Application from '../api/src/models/Application.js';
import Notification from '../api/src/models/Notification.js';
import VerificationRequest from '../api/src/models/VerificationRequest.js';
import User from '../api/src/models/User.js';
import { OtpVerification } from '../api/src/models/OtpVerification.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function createMockResend(sentEmails, { shouldFail = false } = {}) {
  return {
    emails: {
      send: async (payload) => {
        if (shouldFail) {
          throw new Error('Resend transient API failure');
        }
        sentEmails.push(payload);
        return { data: { id: `msg_${sentEmails.length}` }, error: null };
      },
    },
  };
}

test('Template rendering: includes ShowMySkills logo, escapes HTML, and builds plain-text fallback', () => {
  clearTemplateCache();
  const { html, text } = renderEmailTemplate(
    EMAIL_TEMPLATES.INTERNSHIP_APPROVED,
    {
      studentName: '<script>alert(1)</script> Aarav',
      companyName: 'XyphX Labs',
      position: 'Backend Intern',
      status: 'Approved',
      applicationUrl: 'https://showmyskills.xyphx.com/student/applications',
    },
    { subject: EMAIL_SUBJECTS.INTERNSHIP_APPROVED }
  );

  assert.ok(html.includes(EMAIL_BRAND.LOGO_URL));
  assert.ok(html.includes(EMAIL_BRAND.WEBSITE_URL));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(text.includes('Backend Intern'));
  assert.ok(text.includes('https://showmyskills.xyphx.com/student/applications'));
});

test('Environment validation: validates required Resend env variables', () => {
  const prevKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  const invalid = validateEmailConfig();
  assert.equal(invalid.valid, false);
  assert.ok(invalid.missing.includes('RESEND_API_KEY'));

  process.env.RESEND_API_KEY = 're_test_dummy';
  const valid = validateEmailConfig();
  assert.equal(valid.valid, true);

  if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey;
  else delete process.env.RESEND_API_KEY;
});

test('Role normalization: treats Student, student, and null as Student', () => {
  assert.equal(normalizeRoleForNotification(null), 'Student');
  assert.equal(normalizeRoleForNotification('Student'), 'Student');
  assert.equal(normalizeRoleForNotification('student'), 'Student');
  assert.equal(normalizeRoleForNotification('ambassador'), 'Ambassador');

  const unchanged = classifyRoleChange('student', 'Student');
  assert.equal(unchanged.changed, false);

  const firstAssign = classifyRoleChange('Student', 'Ambassador');
  assert.equal(firstAssign.changed, true);
  assert.equal(firstAssign.eventType, 'assigned');

  const roleChange = classifyRoleChange('Ambassador', 'Maintainer');
  assert.equal(roleChange.changed, true);
  assert.equal(roleChange.eventType, 'changed');
});

test('Internship approved & rejected + duplicate status + Resend API failure resilience', async (t) => {
  const sentEmails = [];
  setResendClient(createMockResend(sentEmails));
  clearEmailIdempotencyCache();

  const origFindById = Application.findById;
  const origNotifCreate = Notification.create;
  Notification.create = async () => ({});

  t.after(() => {
    Application.findById = origFindById;
    Notification.create = origNotifCreate;
    setResendClient(null);
    clearEmailIdempotencyCache();
  });

  const appDoc = {
    _id: '507f1f77bcf86cd799439011',
    student: '507f1f77bcf86cd799439012',
    company: '507f1f77bcf86cd799439013',
    companyName: 'Acme Tech',
    roleTitle: 'Full Stack Intern',
    status: 'applied',
    notes: '',
    candidateSnapshot: { name: 'Riya', email: 'riya@example.com' },
    save: async () => appDoc,
    toObject: () => ({ ...appDoc }),
  };
  Application.findById = async () => appDoc;

  // 1. Internship approved -> sends approval email
  const res1 = createMockRes();
  await applicationController.updateStatus(
    { params: { id: appDoc._id }, body: { status: 'accepted' }, user: { id: appDoc.company, role: 'company' } },
    res1,
    (e) => { throw e; }
  );
  assert.equal(res1.statusCode, 200);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].subject, EMAIL_SUBJECTS.INTERNSHIP_APPROVED);
  assert.equal(sentEmails[0].from, EMAIL_BRAND.DEFAULT_FROM);
  assert.ok(sentEmails[0].html.includes('Full Stack Intern'));

  // 2. Same status updated again (or unrelated notes) -> NO duplicate email
  const res2 = createMockRes();
  await applicationController.updateStatus(
    { params: { id: appDoc._id }, body: { status: 'accepted', notes: 'Follow up' }, user: { id: appDoc.company, role: 'company' } },
    res2,
    (e) => { throw e; }
  );
  assert.equal(res2.statusCode, 200);
  assert.equal(sentEmails.length, 1);

  // 3. Internship rejected -> sends rejection email
  appDoc._id = '507f1f77bcf86cd799439014';
  appDoc.status = 'applied';
  const res3 = createMockRes();
  await applicationController.updateStatus(
    { params: { id: appDoc._id }, body: { status: 'rejected', notes: 'Need more backend projects' }, user: { id: appDoc.company, role: 'company' } },
    res3,
    (e) => { throw e; }
  );
  assert.equal(res3.statusCode, 200);
  assert.equal(sentEmails.length, 2);
  assert.equal(sentEmails[1].subject, EMAIL_SUBJECTS.INTERNSHIP_REJECTED);
  assert.ok(sentEmails[1].html.includes('Need more backend projects'));

  // 4. Resend API failure -> application operation still succeeds
  setResendClient(createMockResend(sentEmails, { shouldFail: true }));
  appDoc._id = '507f1f77bcf86cd799439015';
  appDoc.status = 'applied';
  const res4 = createMockRes();
  await applicationController.updateStatus(
    { params: { id: appDoc._id }, body: { status: 'accepted' }, user: { id: appDoc.company, role: 'company' } },
    res4,
    (e) => { throw e; }
  );
  assert.equal(res4.statusCode, 200);
  assert.equal(res4.body.success, true);
});

test('Student verification approved & rejected + duplicate status check', async (t) => {
  const sentEmails = [];
  setResendClient(createMockResend(sentEmails));
  clearEmailIdempotencyCache();

  const origVerifFindById = VerificationRequest.findById;
  const origVerifUpdate = VerificationRequest.findByIdAndUpdate;
  const origUserFindById = User.findById;
  const origUserUpdate = User.findByIdAndUpdate;
  const origNotificationCreate = Notification.create;

  t.after(() => {
    VerificationRequest.findById = origVerifFindById;
    VerificationRequest.findByIdAndUpdate = origVerifUpdate;
    User.findById = origUserFindById;
    User.findByIdAndUpdate = origUserUpdate;
    Notification.create = origNotificationCreate;
    setResendClient(null);
    clearEmailIdempotencyCache();
  });

  let currentStatus = 'pending';
  Notification.create = async () => ({});
  const studentId = '507f1f77bcf86cd799439011';
  const makeVerificationRequest = (id, status) => ({
    _id: id,
    user: { _id: studentId, name: 'Kabir', email: 'kabir@example.com' },
    role: 'student',
    graduationYear: 2028,
    status,
  });
  VerificationRequest.findById = (id) => ({
    select: async () => ({ _id: id, status: currentStatus }),
    populate: async () => makeVerificationRequest(id, currentStatus),
  });
  VerificationRequest.findByIdAndUpdate = (id, update) => {
    currentStatus = update.$set.status;
    return {
      populate: async () => makeVerificationRequest(id, currentStatus),
    };
  };
  User.findById = () => ({
    select: async () => ({ _id: studentId, name: 'Kabir', email: 'kabir@example.com' }),
  });
  User.findByIdAndUpdate = async () => ({ _id: 'stu-1' });

  // Approved
  const res1 = createMockRes();
  await adminController.reviewVerification(
    { params: { id: 'ver-1' }, body: { status: 'approved' }, user: { id: 'adm-1' } },
    res1,
    (e) => { throw e; }
  );
  assert.equal(res1.statusCode, 200);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].subject, EMAIL_SUBJECTS.STUDENT_VERIFICATION_APPROVED);

  // Same status again -> no duplicate email
  const res2 = createMockRes();
  await adminController.reviewVerification(
    { params: { id: 'ver-1' }, body: { status: 'approved' }, user: { id: 'adm-1' } },
    res2,
    (e) => { throw e; }
  );
  assert.equal(res2.statusCode, 200);
  assert.equal(sentEmails.length, 1);

  // Rejected from pending
  currentStatus = 'pending';
  const res3 = createMockRes();
  await adminController.reviewVerification(
    { params: { id: 'ver-2' }, body: { status: 'rejected', rejectionReason: 'Blurry ID card' }, user: { id: 'adm-1' } },
    res3,
    (e) => { throw e; }
  );
  assert.equal(res3.statusCode, 200);
  assert.equal(sentEmails.length, 2);
  assert.equal(sentEmails[1].subject, EMAIL_SUBJECTS.STUDENT_VERIFICATION_REJECTED);
  assert.ok(sentEmails[1].html.includes('Blurry ID card'));
});

test('Role assignment, role change, and same-normalized-role suppression', async (t) => {
  const sentEmails = [];
  setResendClient(createMockResend(sentEmails));
  clearEmailIdempotencyCache();

  const origUserFindById = User.findById;
  const origUserFindOneAndUpdate = User.findOneAndUpdate;

  t.after(() => {
    User.findById = origUserFindById;
    User.findOneAndUpdate = origUserFindOneAndUpdate;
    setResendClient(null);
    clearEmailIdempotencyCache();
  });

  let storedTag = 'Student';
  User.findById = () => ({
    select: async () => ({ _id: 'stu-2', role: 'student', roleTag: storedTag }),
  });
  User.findOneAndUpdate = (query, update) => ({
    select: async () => {
      storedTag = update.$set.roleTag;
      return {
        _id: 'stu-2',
        name: 'Meera',
        email: 'meera@example.com',
        role: 'student',
        roleTag: storedTag,
      };
    },
  });

  // 1. Same normalized role ('student' -> 'Student') -> NO email
  const resSame = createMockRes();
  await adminController.updateRoleTag(
    { params: { id: 'stu-2' }, body: { roleTag: 'student' } },
    resSame,
    (e) => { throw e; }
  );
  assert.equal(resSame.statusCode, 200);
  assert.equal(sentEmails.length, 0);

  // 2. First assignment ('Student' -> 'Ambassador') -> Role Assigned email
  const resAssign = createMockRes();
  await adminController.updateRoleTag(
    { params: { id: 'stu-2' }, body: { roleTag: 'Ambassador' } },
    resAssign,
    (e) => { throw e; }
  );
  assert.equal(resAssign.statusCode, 200);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].subject, EMAIL_SUBJECTS.ROLE_ASSIGNED);

  // 3. Existing role changed ('Ambassador' -> 'Maintainer') -> Role Changed email
  const resChange = createMockRes();
  await adminController.updateRoleTag(
    { params: { id: 'stu-2' }, body: { roleTag: 'Maintainer' } },
    resChange,
    (e) => { throw e; }
  );
  assert.equal(resChange.statusCode, 200);
  assert.equal(sentEmails.length, 2);
  assert.equal(sentEmails[1].subject, EMAIL_SUBJECTS.ROLE_CHANGED);
});

test('Account deletion OTP, Email verification, and Forgot password workflows', async (t) => {
  const sentEmails = [];
  setResendClient(createMockResend(sentEmails));
  clearEmailIdempotencyCache();

  const origUserFindById = User.findById;
  const origUserFindOne = User.findOne;
  const origUserDelete = User.findByIdAndDelete;
  const origOtpFindOne = OtpVerification.findOne;
  const origOtpUpdate = OtpVerification.findOneAndUpdate;

  t.after(() => {
    User.findById = origUserFindById;
    User.findOne = origUserFindOne;
    User.findByIdAndDelete = origUserDelete;
    OtpVerification.findOne = origOtpFindOne;
    OtpVerification.findOneAndUpdate = origOtpUpdate;
    setResendClient(null);
    clearEmailIdempotencyCache();
  });

  const userRecord = {
    _id: 'usr-1',
    name: 'Ananya',
    email: 'ananya@example.com',
    passwordResetOtp: null,
    passwordResetOtpExpires: null,
    save: async () => userRecord,
  };

  let storedOtpRecord = null;
  let deletedUserId = null;

  User.findById = () => ({ select: async () => userRecord });
  User.findOne = async ({ email }) => (email === userRecord.email ? userRecord : null);
  User.findByIdAndDelete = async (id) => {
    deletedUserId = id;
    return userRecord;
  };
  OtpVerification.findOne = async () => storedOtpRecord;
  OtpVerification.findOneAndUpdate = async (_q, update) => {
    storedOtpRecord = {
      ...update,
      attempts: 0,
      lastSentAt: new Date(),
      updatedAt: new Date(),
      save: async () => storedOtpRecord,
    };
    return storedOtpRecord;
  };

  // 1. Account deletion OTP requested
  const delReq = await userService.requestAccountDeletionOtp('usr-1');
  assert.equal(delReq.success, true);
  assert.equal(deletedUserId, null);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].subject, EMAIL_SUBJECTS.ACCOUNT_DELETION_OTP);
  const otpMatch = sentEmails[0].text.match(/\b(\d{6})\b/);
  assert.ok(otpMatch, 'OTP should be present in account deletion email');

  // Wrong OTP does not delete account
  await assert.rejects(() => userService.confirmAccountDeletion('usr-1', '000000'));
  assert.equal(deletedUserId, null);

  // Correct OTP deletes account
  const delConfirm = await userService.confirmAccountDeletion('usr-1', otpMatch[1]);
  assert.equal(delConfirm.success, true);
  assert.equal(deletedUserId, 'usr-1');

  // 2. Forgot password requested -> reset email + anti-enumeration
  const forgotRes = await userService.sendPasswordResetOtp('ananya@example.com');
  assert.equal(forgotRes.success, true);
  assert.equal(sentEmails.length, 2);
  assert.equal(sentEmails[1].subject, EMAIL_SUBJECTS.FORGOT_PASSWORD);
  assert.ok(sentEmails[1].text.includes('/forgot-password?token='));

  const unknownForgot = await userService.sendPasswordResetOtp('nobody@example.com');
  assert.equal(unknownForgot.success, true);
  assert.equal(sentEmails.length, 2);

  // 3. Direct email verification template dispatch
  const verifRes = await sendEmail({
    to: 'ananya@example.com',
    subject: EMAIL_SUBJECTS.EMAIL_VERIFICATION,
    template: EMAIL_TEMPLATES.EMAIL_VERIFICATION,
    data: {
      name: 'Ananya',
      verificationUrl: 'https://showmyskills.xyphx.com/verify-email?token=abc',
      expiresInMinutes: 15,
      linkOrCodeLabel: 'link',
    },
  });
  assert.equal(verifRes.success, true);
  assert.equal(sentEmails.length, 3);
  assert.equal(sentEmails[2].subject, EMAIL_SUBJECTS.EMAIL_VERIFICATION);
});
