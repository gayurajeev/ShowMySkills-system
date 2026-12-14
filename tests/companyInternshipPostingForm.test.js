import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { validateInternshipPayload } from '../api/src/validators/internshipValidator.js';
import { uploadInternshipPoster } from '../api/src/services/uploadService.js';
import { uploadController } from '../api/src/controllers/uploadController.js';
import { updateExistingInternship } from '../api/src/controllers/internshipController.js';
import { applicationController } from '../api/src/controllers/applicationController.js';
import {
  applyEffectiveInternshipStatus,
  isInternshipDeadlinePassed,
  normalizeApplicationDeadline,
  resolveEffectiveInternshipStatus,
} from '../api/src/utils/internshipDeadline.js';
import { getInternships, getInternshipById } from '../api/src/services/internshipService.js';
import {
  formatApplicationEndDate,
  formatDeadlineDateInputValue,
  isInternshipDeadlinePassed as isWebDeadlinePassed,
  mapInternship,
  resolveEffectiveInternshipStatus as resolveWebEffectiveStatus,
} from '../web/src/lib/internshipDeck.js';
import { uploadService as webUploadService } from '../web/src/services/apiClient.js';
import Internship from '../api/src/models/Internship.js';
import Application from '../api/src/models/Application.js';
import User from '../api/src/models/User.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper to run validateInternshipPayload
const runValidation = (body, method = 'PUT') => {
  let statusCode = null;
  let jsonResponse = null;
  let nextCalled = false;

  const req = { body, method };
  const res = {
    status: (code) => {
      statusCode = code;
      return res;
    },
    json: (data) => {
      jsonResponse = data;
      return res;
    },
  };

  validateInternshipPayload(req, res, () => {
    nextCalled = true;
  });

  return { nextCalled, statusCode, jsonResponse, body: req.body };
};

// ──── Location Validation Tests ────

test('Location: Onsite mode requires a non-empty location', () => {
  const result1 = runValidation({ mode: 'onsite', location: '' });
  assert.strictEqual(result1.nextCalled, false);
  assert.strictEqual(result1.statusCode, 400);
  assert.match(result1.jsonResponse.message, /Location is required for Onsite and Hybrid/);

  const result2 = runValidation({ mode: 'onsite', location: '   ' });
  assert.strictEqual(result2.nextCalled, false);
  assert.strictEqual(result2.statusCode, 400);

  const result3 = runValidation({ mode: 'onsite' });
  assert.strictEqual(result3.nextCalled, false);
  assert.strictEqual(result3.statusCode, 400);

  const validResult = runValidation({ mode: 'onsite', location: '  Bengaluru, India  ' });
  assert.strictEqual(validResult.nextCalled, true);
  assert.strictEqual(validResult.body.location, 'Bengaluru, India');
});

test('Location: Hybrid mode requires a non-empty location', () => {
  const invalid = runValidation({ mode: 'hybrid', location: '' });
  assert.strictEqual(invalid.nextCalled, false);
  assert.strictEqual(invalid.statusCode, 400);
  assert.match(invalid.jsonResponse.message, /Location is required for Onsite and Hybrid/);

  const valid = runValidation({ mode: 'hybrid', location: 'Hyderabad, Tech City' });
  assert.strictEqual(valid.nextCalled, true);
  assert.strictEqual(valid.body.location, 'Hyderabad, Tech City');
});

test('Location: Remote mode clears empty or stale physical locations', () => {
  // Empty location passes and is cleared
  const validRemote = runValidation({ mode: 'remote', location: '' });
  assert.strictEqual(validRemote.nextCalled, true);
  assert.strictEqual(validRemote.body.location, '');

  // A stale physical location is cleared before saving
  const staleRemote = runValidation({ mode: 'remote', location: 'Mumbai Office Floor 3' });
  assert.strictEqual(staleRemote.nextCalled, true);
  assert.strictEqual(staleRemote.body.location, '');
});

// ──── Duration Validation Tests ────

test('Duration: Rejects empty duration', () => {
  const result = runValidation({ duration: '' });
  assert.strictEqual(result.nextCalled, false);
  assert.strictEqual(result.statusCode, 400);
  assert.match(result.jsonResponse.message, /Duration cannot be empty/);
});

test('Duration: Accepts valid preset and custom durations', () => {
  const preset = runValidation({ duration: '3 Months' });
  assert.strictEqual(preset.nextCalled, true);
  assert.strictEqual(preset.body.duration, '3 Months');

  const custom = runValidation({ duration: '10 Weeks' });
  assert.strictEqual(custom.nextCalled, true);
  assert.strictEqual(custom.body.duration, '10 Weeks');

  const fractional = runValidation({ duration: '1.5 Months' });
  assert.strictEqual(fractional.nextCalled, true);
  assert.strictEqual(fractional.body.duration, '1.5 Months');
});

test('Duration: Rejects unsupported units and malformed custom values', () => {
  for (const duration of ['10 Days', '1.5.2 Months', '1Months']) {
    const result = runValidation({ duration });
    assert.strictEqual(result.nextCalled, false, `${duration} should be rejected`);
    assert.strictEqual(result.statusCode, 400);
  }
});

test('Duration: Rejects zero or negative duration values', () => {
  const zeroResult = runValidation({ duration: '0 Weeks' });
  assert.strictEqual(zeroResult.nextCalled, false);
  assert.strictEqual(zeroResult.statusCode, 400);
  assert.match(zeroResult.jsonResponse.message, /Duration must be greater than zero/);

  const negativeResult = runValidation({ duration: '-3 Months' });
  assert.strictEqual(negativeResult.nextCalled, false);
  assert.strictEqual(negativeResult.statusCode, 400);
  assert.match(negativeResult.jsonResponse.message, /Duration must be greater than zero/);
});

// ──── Required Skills Validation Tests ────

test('Skills: Rejects empty skills or empty skills array', () => {
  const emptyStr = runValidation({ skills: '' });
  assert.strictEqual(emptyStr.nextCalled, false);
  assert.strictEqual(emptyStr.statusCode, 400);
  assert.match(emptyStr.jsonResponse.message, /At least one required skill must be provided/);

  const emptyArr = runValidation({ skills: [] });
  assert.strictEqual(emptyArr.nextCalled, false);
  assert.strictEqual(emptyArr.statusCode, 400);
});

test('Skills: Accepts comma-separated string or array and trims', () => {
  const strSkills = runValidation({ skills: ' React , TypeScript , Node.js ' });
  assert.strictEqual(strSkills.nextCalled, true);
  assert.deepStrictEqual(strSkills.body.skills, ['React', 'TypeScript', 'Node.js']);

  const arrSkills = runValidation({ skills: ['Python', ' Django '] });
  assert.strictEqual(arrSkills.nextCalled, true);
  assert.deepStrictEqual(arrSkills.body.skills, ['Python', 'Django']);
});

// ──── Compensation Choices and Range Validation Tests ────

test('Compensation: Paid requires valid min and max amounts', () => {
  const missingAmounts = runValidation({ compensationType: 'paid', stipendMin: '', stipendMax: '' });
  assert.strictEqual(missingAmounts.nextCalled, false);
  assert.strictEqual(missingAmounts.statusCode, 400);
  assert.match(missingAmounts.jsonResponse.message, /Minimum and maximum monthly stipend amounts are required/);

  const negativeAmount = runValidation({ compensationType: 'paid', stipendMin: -5000, stipendMax: 20000 });
  assert.strictEqual(negativeAmount.nextCalled, false);
  assert.strictEqual(negativeAmount.statusCode, 400);
  assert.match(negativeAmount.jsonResponse.message, /cannot be negative/);

  const invalidRange = runValidation({ compensationType: 'paid', stipendMin: 25000, stipendMax: 20000 });
  assert.strictEqual(invalidRange.nextCalled, false);
  assert.strictEqual(invalidRange.statusCode, 400);
  assert.match(invalidRange.jsonResponse.message, /Minimum stipend cannot exceed maximum stipend/);

  const equalRange = runValidation({ compensationType: 'paid', stipendMin: 20000, stipendMax: 20000 });
  assert.strictEqual(equalRange.nextCalled, true);
  assert.strictEqual(equalRange.body.stipendMax, 20000);

  const validPaid = runValidation({ compensationType: 'paid', stipendMin: 15000, stipendMax: 25000 });
  assert.strictEqual(validPaid.nextCalled, true);
  assert.strictEqual(validPaid.body.compensationType, 'paid');
  assert.strictEqual(validPaid.body.stipendMin, 15000);
  assert.strictEqual(validPaid.body.stipendMax, 25000);
  assert.match(validPaid.body.stipendText, /15,000.*25,000/);
});

test('Compensation: Paid supports a fixed amount and rejects incompatible or invalid values', () => {
  const fixed = runValidation({ compensationType: 'paid', stipendMode: 'fixed', stipendMin: '25000' });
  assert.equal(fixed.nextCalled, true);
  assert.equal(fixed.body.stipendMin, 25000);
  assert.equal(fixed.body.stipendMax, 25000);
  assert.equal(fixed.body.stipendText, '₹25,000 / month');

  for (const stipendMin of ['-1', 'nope', 'Infinity']) {
    const invalid = runValidation({ compensationType: 'paid', stipendMode: 'fixed', stipendMin });
    assert.equal(invalid.nextCalled, false);
  }
  const incompatible = runValidation({ compensationType: 'paid', stipendMode: 'fixed', stipendMin: 1000, stipendMax: 2000 });
  assert.equal(incompatible.nextCalled, false);
});

test('Compensation: Unpaid saves zero amounts and sets Unpaid label', () => {
  const unpaidResult = runValidation({ compensationType: 'unpaid', stipendMin: 5000, stipendMax: 10000 });
  assert.strictEqual(unpaidResult.nextCalled, true);
  assert.strictEqual(unpaidResult.body.compensationType, 'unpaid');
  assert.strictEqual(unpaidResult.body.stipendMin, 0);
  assert.strictEqual(unpaidResult.body.stipendMax, 0);
  assert.strictEqual(unpaidResult.body.stipendText, 'Unpaid');
  assert.strictEqual(unpaidResult.body.stipend, 'Unpaid');
});

test('Compensation: Flexible allows optional range and enforces validation if entered', () => {
  // Without amounts
  const flexibleEmpty = runValidation({ compensationType: 'flexible' });
  assert.strictEqual(flexibleEmpty.nextCalled, true);
  assert.strictEqual(flexibleEmpty.body.compensationType, 'flexible');
  assert.strictEqual(flexibleEmpty.body.stipendMin, 0);
  assert.strictEqual(flexibleEmpty.body.stipendMax, 0);
  assert.strictEqual(flexibleEmpty.body.stipendText, 'Flexible');

  // With invalid amounts (max <= min)
  const flexibleInvalid = runValidation({ compensationType: 'flexible', stipendMin: 30000, stipendMax: 20000 });
  assert.strictEqual(flexibleInvalid.nextCalled, false);
  assert.strictEqual(flexibleInvalid.statusCode, 400);
  assert.match(flexibleInvalid.jsonResponse.message, /Maximum stipend must be greater than minimum stipend/);

  // With valid amounts
  const flexibleValid = runValidation({ compensationType: 'flexible', stipendMin: 10000, stipendMax: 20000 });
  assert.strictEqual(flexibleValid.nextCalled, true);
  assert.strictEqual(flexibleValid.body.stipendMin, 10000);
  assert.strictEqual(flexibleValid.body.stipendMax, 20000);
  assert.match(flexibleValid.body.stipendText, /Flexible/);
});

test('Compensation: Skill-based stores no monetary stipend', () => {
  const result = runValidation({ compensationType: 'skill-based', stipendMin: 12000, stipendMax: 25000 });
  assert.equal(result.nextCalled, true);
  assert.equal(result.body.compensationType, 'skill-based');
  assert.equal(result.body.stipendMin, 0);
  assert.equal(result.body.stipendMax, 0);
  assert.equal(result.body.stipendText, 'Skill-based');
});

test('Compensation: Missing type preserves the existing paid default; unknown types are rejected', () => {
  const missing = runValidation({ role: 'Intern', duration: '3 Months', skills: ['JavaScript'], stipendMin: 10000, stipendMax: 15000 }, 'POST');
  assert.equal(missing.nextCalled, true);
  assert.equal(missing.body.compensationType, 'paid');
  const invalid = runValidation({ role: 'Intern', duration: '3 Months', skills: ['JavaScript'], compensationType: 'equity' }, 'POST');
  assert.equal(invalid.nextCalled, false);
});

// ──── Poster Image & Storage Tests ────

test('Poster Image: Schema defines posterImage and compensationType', () => {
  const schema = Internship.schema.paths;
  assert.ok(schema.posterImage, 'posterImage path must exist in Internship schema');
  assert.ok(schema.compensationType, 'compensationType path must exist in Internship schema');
  assert.deepStrictEqual(schema.compensationType.enumValues, ['paid', 'unpaid', 'skill-based', 'flexible']);
  assert.deepStrictEqual(schema.stipendMode.enumValues, ['fixed', 'range']);
});

test('Poster Image Upload Controller: rejects request without file', async () => {
  let statusCode = null;
  let jsonResponse = null;

  const req = { file: null };
  const res = {
    status: (code) => {
      statusCode = code;
      return res;
    },
    json: (data) => {
      jsonResponse = data;
      return res;
    },
  };

  await uploadController.handleInternshipPosterUpload(req, res, () => {});

  assert.strictEqual(statusCode, 400);
  assert.strictEqual(jsonResponse.success, false);
  assert.match(jsonResponse.message, /No poster image uploaded/);
});

test('Poster Image Upload Controller: formats and returns URL for uploaded file', async () => {
  let statusCode = null;
  let jsonResponse = null;

  const req = {
    file: {
      filename: 'poster-12345.png',
      size: 1024,
      mimetype: 'image/png',
    },
  };
  const res = {
    status: (code) => {
      statusCode = code;
      return res;
    },
    json: (data) => {
      jsonResponse = data;
      return res;
    },
  };

  await uploadController.handleInternshipPosterUpload(req, res, () => {});

  assert.strictEqual(statusCode, 201);
  assert.strictEqual(jsonResponse.success, true);
  assert.match(jsonResponse.data.url, /\/uploads\/internship-posters\/poster-12345\.png/);
});

test('Web Client: uploadService exports uploadInternshipPoster', () => {
  assert.strictEqual(typeof webUploadService.uploadInternshipPoster, 'function');
});

// ──── Application End Date & Modal Layout Tests ────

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

function makeQueryChain(value) {
  return {
    select: () => makeQueryChain(value),
    sort: () => makeQueryChain(value),
    skip: () => makeQueryChain(value),
    limit: () => makeQueryChain(value),
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
}

test('Application End Date: validation, optional blank handling, and UTC calendar normalization', () => {
  // Optional blank / null / omitted
  assert.deepStrictEqual(normalizeApplicationDeadline(undefined), {
    provided: false,
    valid: true,
    value: undefined,
  });
  assert.deepStrictEqual(normalizeApplicationDeadline(''), {
    provided: true,
    valid: true,
    value: null,
  });
  assert.deepStrictEqual(normalizeApplicationDeadline(null), {
    provided: true,
    valid: true,
    value: null,
  });

  // Valid calendar date normalized to end of UTC day
  const normalized = normalizeApplicationDeadline('2027-03-15');
  assert.strictEqual(normalized.valid, true);
  assert.strictEqual(normalized.value.toISOString(), '2027-03-15T23:59:59.999Z');
  assert.strictEqual(formatDeadlineDateInputValue(normalized.value), '2027-03-15');
  assert.strictEqual(formatApplicationEndDate(normalized.value), 'Mar 15, 2027');

  // Rejects impossible calendar dates & malformed strings
  assert.strictEqual(normalizeApplicationDeadline('2026-02-30').valid, false);
  assert.strictEqual(normalizeApplicationDeadline('invalid-date').valid, false);

  // Validator middleware accepts blank, normalizes valid date, rejects invalid date
  const createWithoutDeadline = runValidation(
    {
      role: 'Backend Intern',
      department: 'Engineering',
      track: 'Development',
      mode: 'remote',
      duration: '3 Months',
      skills: ['Node.js'],
      compensationType: 'unpaid',
    },
    'POST'
  );
  assert.strictEqual(createWithoutDeadline.nextCalled, true);

  const createBlankDeadline = runValidation(
    {
      role: 'Backend Intern',
      department: 'Engineering',
      track: 'Development',
      mode: 'remote',
      duration: '3 Months',
      skills: ['Node.js'],
      compensationType: 'unpaid',
      applicationDeadline: '',
    },
    'POST'
  );
  assert.strictEqual(createBlankDeadline.nextCalled, true);
  assert.strictEqual(createBlankDeadline.body.applicationDeadline, null);

  const invalidDeadline = runValidation({ applicationDeadline: '2026-02-30' }, 'PUT');
  assert.strictEqual(invalidDeadline.nextCalled, false);
  assert.strictEqual(invalidDeadline.statusCode, 400);
});

test('Application End Date: automatic closure when expired and unchanged behavior when omitted', async (t) => {
  const refNow = new Date('2026-12-13T12:00:00.000Z');
  const pastPosting = { _id: '64f1a2b3c4d5e6f7a8b9c010', status: 'active', applicationDeadline: '2026-12-10T23:59:59.999Z' };
  const todayPosting = { _id: '64f1a2b3c4d5e6f7a8b9c011', status: 'active', applicationDeadline: '2026-12-13T23:59:59.999Z' };
  const noEndPosting = { _id: '64f1a2b3c4d5e6f7a8b9c012', status: 'active', applicationDeadline: null };

  assert.strictEqual(isInternshipDeadlinePassed(pastPosting, refNow), true);
  assert.strictEqual(resolveEffectiveInternshipStatus(pastPosting, refNow), 'closed');
  assert.strictEqual(applyEffectiveInternshipStatus(pastPosting, refNow).status, 'closed');
  assert.strictEqual(applyEffectiveInternshipStatus(pastPosting, refNow).isDeadlineExpired, true);

  assert.strictEqual(isInternshipDeadlinePassed(todayPosting, refNow), false);
  assert.strictEqual(resolveEffectiveInternshipStatus(todayPosting, refNow), 'active');

  assert.strictEqual(isInternshipDeadlinePassed(noEndPosting, refNow), false);
  assert.strictEqual(resolveEffectiveInternshipStatus(noEndPosting, refNow), 'active');

  // Web helpers match identically
  assert.strictEqual(isWebDeadlinePassed(pastPosting, refNow), true);
  assert.strictEqual(resolveWebEffectiveStatus(pastPosting, refNow), 'closed');
  assert.strictEqual(resolveWebEffectiveStatus(noEndPosting, refNow), 'active');
  assert.strictEqual(mapInternship(pastPosting).status, 'closed');

  // Service getInternships excludes expired from active list and getInternshipById marks expired as closed
  const origFind = Internship.find;
  const origCount = Internship.countDocuments;
  const origFindById = Internship.findById;
  let capturedFilter = null;

  Internship.find = (filter) => {
    capturedFilter = filter;
    return makeQueryChain([pastPosting]);
  };
  Internship.countDocuments = async () => 1;
  Internship.findById = () => makeQueryChain(pastPosting);

  t.after(() => {
    Internship.find = origFind;
    Internship.countDocuments = origCount;
    Internship.findById = origFindById;
  });

  const activeList = await getInternships({}, refNow);
  assert.strictEqual(capturedFilter.status, 'active');
  assert.ok(Array.isArray(capturedFilter.$or));
  assert.strictEqual(activeList.items[0].status, 'closed');

  const detail = await getInternshipById('64f1a2b3c4d5e6f7a8b9c010', refNow);
  assert.strictEqual(detail.status, 'closed');
  assert.strictEqual(detail.isDeadlineExpired, true);
});

test('Application End Date: company editing or clearing updates open status and blocks expired applications on API', async (t) => {
  const companyId = new mongoose.Types.ObjectId().toString();
  const studentId = new mongoose.Types.ObjectId().toString();
  const postingId = new mongoose.Types.ObjectId().toString();

  let dbPosting = {
    _id: postingId,
    company: 'Northstar',
    role: 'Platform Intern',
    status: 'active',
    applicationDeadline: new Date('2020-01-01T23:59:59.999Z'),
    postedBy: companyId,
    applicantsCount: 2,
    description: 'Build platform APIs',
    posterImage: '',
  };

  const origInternshipFindById = Internship.findById;
  const origInternshipFindByIdAndUpdate = Internship.findByIdAndUpdate;
  const origAppExists = Application.exists;
  const origAppDistinct = Application.distinct;
  const origAppFindOne = Application.findOne;
  const origAppCreate = Application.create;
  const origUserFindById = User.findById;

  Internship.findById = () => makeQueryChain(dbPosting);
  Internship.findByIdAndUpdate = async (_id, update) => {
    dbPosting = { ...dbPosting, ...(update.$set || {}) };
    return dbPosting;
  };
  Application.exists = async () => true;
  Application.distinct = async () => [];
  Application.findOne = async () => null;
  Application.create = async (payload) => ({ _id: new mongoose.Types.ObjectId().toString(), ...payload });
  User.findById = async () => ({
    _id: studentId,
    role: 'student',
    name: 'Test Student',
    headline: 'CS Undergraduate',
    college: 'NIT',
    email: 'student@example.test',
    collegeIdVerified: true,
    studentVerificationStatus: 'approved',
    graduationYear: new Date().getFullYear() + 1,
    graduationYearVerified: true,
    skills: [{ name: 'JavaScript' }],
    location: 'Bengaluru',
    profileIcon: 'https://example.test/avatar.png',
    phone: '+919999999999',
    course: 'B.Tech',
    branch: 'CSE',
    experienceLevel: 'Fresher',
    resumeUrl: '/uploads/resumes/test.pdf',
  });

  t.after(() => {
    Internship.findById = origInternshipFindById;
    Internship.findByIdAndUpdate = origInternshipFindByIdAndUpdate;
    Application.exists = origAppExists;
    Application.distinct = origAppDistinct;
    Application.findOne = origAppFindOne;
    Application.create = origAppCreate;
    User.findById = origUserFindById;
  });

  // 1. Direct API application against expired posting is blocked with 400 DEADLINE_EXPIRED
  const applyExpiredRes = createMockRes();
  await applicationController.apply(
    { user: { id: studentId, role: 'student' }, body: { internshipId: postingId } },
    applyExpiredRes,
    (err) => { throw err; }
  );
  assert.strictEqual(applyExpiredRes.statusCode, 400);
  assert.strictEqual(applyExpiredRes.body.code, 'DEADLINE_EXPIRED');

  // 2. Reopening without updating expired deadline returns 400
  const reopenExpiredRes = createMockRes();
  await updateExistingInternship(
    { params: { id: postingId }, user: { id: companyId, role: 'company' }, body: { status: 'active' } },
    reopenExpiredRes,
    (err) => { throw err; }
  );
  assert.strictEqual(reopenExpiredRes.statusCode, 400);
  assert.strictEqual(reopenExpiredRes.body.code, 'DEADLINE_EXPIRED');

  // 3. Company moves deadline to a past date -> closed automatically (even with applicants)
  dbPosting.status = 'active';
  dbPosting.applicationDeadline = null;
  const closeByPastDateRes = createMockRes();
  await updateExistingInternship(
    {
      params: { id: postingId },
      user: { id: companyId, role: 'company' },
      body: { applicationDeadline: '2020-02-01' },
    },
    closeByPastDateRes,
    (err) => { throw err; }
  );
  assert.strictEqual(closeByPastDateRes.statusCode, 200);
  assert.strictEqual(closeByPastDateRes.body.data.status, 'closed');

  // 4. Company extends deadline to a future date -> reopens automatically
  const extendDeadlineRes = createMockRes();
  await updateExistingInternship(
    {
      params: { id: postingId },
      user: { id: companyId, role: 'company' },
      body: { applicationDeadline: '2099-12-31' },
    },
    extendDeadlineRes,
    (err) => { throw err; }
  );
  assert.strictEqual(extendDeadlineRes.statusCode, 200);
  assert.strictEqual(extendDeadlineRes.body.data.status, 'active');

  // 5. Company sets past date again (closes), then clears deadline -> reopens cleanly
  dbPosting.status = 'closed';
  dbPosting.applicationDeadline = new Date('2020-02-01T23:59:59.999Z');
  const clearDeadlineRes = createMockRes();
  await updateExistingInternship(
    {
      params: { id: postingId },
      user: { id: companyId, role: 'company' },
      body: { applicationDeadline: null },
    },
    clearDeadlineRes,
    (err) => { throw err; }
  );
  assert.strictEqual(clearDeadlineRes.statusCode, 200);
  assert.strictEqual(clearDeadlineRes.body.data.applicationDeadline, null);
  assert.strictEqual(clearDeadlineRes.body.data.status, 'active');

  // 6. Once deadline is cleared/extended and posting is active, direct application is permitted again
  const applyReopenedRes = createMockRes();
  await applicationController.apply(
    { user: { id: studentId, role: 'student' }, body: { internshipId: postingId } },
    applyReopenedRes,
    (err) => { throw err; }
  );
  assert.strictEqual(applyReopenedRes.statusCode, 201);
});

test('UI Contracts: /company/internships modal overlap fix, calendar end-date inputs, and student views', () => {
  const companyPagePath = path.resolve(__dirname, '../web/src/app/company/internships/page.jsx');
  const detailClientPath = path.resolve(__dirname, '../web/src/app/internships/[id]/InternshipDetailClient.jsx');
  const cardPath = path.resolve(__dirname, '../web/src/features/internships/InternshipCard.jsx');
  const savedViewPath = path.resolve(__dirname, '../web/src/features/internships/SavedInternshipsView.jsx');

  const companyContent = fs.readFileSync(companyPagePath, 'utf8');
  const detailContent = fs.readFileSync(detailClientPath, 'utf8');
  const cardContent = fs.readFileSync(cardPath, 'utf8');
  const savedContent = fs.readFileSync(savedViewPath, 'utf8');

  // Modals sit above sticky header (z-[60]) & fixed sidebar (z-[100]) with pinned header + scrollable form body
  assert.ok(companyContent.includes('data-testid="create-posting-modal"'));
  assert.ok(companyContent.includes('data-testid="edit-posting-modal"'));
  assert.ok(companyContent.includes('z-[120]'));
  assert.ok(companyContent.includes('max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col overflow-hidden'));
  assert.ok(companyContent.includes('flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4'));

  // Optional Application End Date date pickers with Clear button on create and edit modals
  assert.ok(companyContent.includes('id="create-application-end-date"'));
  assert.ok(companyContent.includes('id="edit-application-end-date"'));
  assert.ok(companyContent.includes('type="date"'));
  assert.ok(companyContent.includes('Application End Date (Optional)'));
  assert.ok(companyContent.includes('Clear date'));

  // Company card, Student card, Detail page, and Saved view all reflect end date & deadline closure
  assert.ok(companyContent.includes('Closed (End Date Passed)'));
  assert.ok(cardContent.includes('Ends {endDateText}'));
  assert.ok(detailContent.includes('resolveEffectiveInternshipStatus(internship)'));
  assert.ok(detailContent.includes('data-testid="detail-posting-closed-notice"'));
  assert.ok(savedContent.includes('resolveEffectiveInternshipStatus(intern)'));
});
