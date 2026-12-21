import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import express from 'express';
import http from 'node:http';
import { stubSessions } from '../api/tests/sessionFixture.js';

import { User, STUDENT_EXPERIENCE_LEVELS as SERVER_STUDENT_EXPERIENCE_LEVELS } from '../api/src/models/User.js';
import authRoutes from '../api/src/routes/authRoutes.js';
import { noSqlSanitizer, xssSanitizer, hppProtection } from '../api/src/middleware/security.js';
import { validateProfileUpdate } from '../api/src/validators/authValidator.js';
import { userService } from '../api/src/services/userService.js';
import { authController } from '../api/src/controllers/authController.js';
import { userController } from '../api/src/controllers/userController.js';
import {
  getSettingsConfigForRole,
  buildProfileUpdatePayload,
  buildNotificationUpdatePayload,
  parseCommaSeparatedInterests,
  formatInterestsInput,
  mapUserToSettingsProfile,
  normalizeOptionalWebUrl,
  STUDENT_EXPERIENCE_LEVELS,
} from '../web/src/features/settings/roleSettingsConfig.mjs';
import { getMissingStudentProfileFields } from '../web/src/features/profile/profileUtils.mjs';
import { sanitizeProfileUpdate } from '../api/src/utils/profileUpdateSanitizer.js';
import { validateRoleSettingsPayload } from '../api/src/utils/roleSettingsPolicy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const settingsPagePath = path.resolve(__dirname, '../web/src/app/settings/page.jsx');
const settingsPageSource = fs.readFileSync(settingsPagePath, 'utf-8');

const createMockResponse = () => {
  const res = {
    statusCode: 200,
    body: null,
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

// ─────────────────────────────────────────────────────────────
// 1. UI ROLE CONFIGURATION & SETTINGS PAGE STRUCTURE
// ─────────────────────────────────────────────────────────────

test('Role Settings UI Config: Admin sees only Profile Info, Account & Security, Notifications (no Privacy)', () => {
  const adminConfig = getSettingsConfigForRole('admin');
  assert.deepEqual(
    adminConfig.tabs.map((t) => t.id),
    ['profile', 'security', 'notifications']
  );
  assert.equal(adminConfig.profileBadgeLabel, 'Platform Administrator');
  assert(adminConfig.headerSubtitle.includes('administrator'));

  const notifKeys = adminConfig.notificationOptions.map((n) => n.key);
  assert.deepEqual(notifKeys, [
    'securityAlerts',
    'adminAccessRequests',
    'verificationReviews',
    'supportTickets',
  ]);

  // Payload builder strips all student/company/college fields for admin
  const adminPayload = buildProfileUpdatePayload('admin', {
    name: '  Dev Admin  ',
    college: 'MIT',
    department: 'CSE',
    resumeUrl: 'https://example.com/resume.pdf',
    github: 'https://github.com/test',
    linkedin: 'https://linkedin.com/in/test',
    bio: 'Career bio',
    headline: 'Student headline',
    email: 'other@example.com',
  });
  assert.deepEqual(adminPayload, { name: 'Dev Admin' });
});

test('Role Settings UI Config: Student preserves all 4 tabs and full student profile fields', () => {
  const studentConfig = getSettingsConfigForRole('student');
  assert.deepEqual(
    studentConfig.tabs.map((t) => t.id),
    ['profile', 'security', 'notifications', 'privacy']
  );

  const studentPayload = buildProfileUpdatePayload('student', {
    name: 'Alex Morgan',
    headline: 'Full Stack Student',
    college: 'CET Trivandrum',
    course: 'B.Tech',
    branch: 'Computer Science',
    department: 'B.Tech CSE',
    location: 'Kochi, Kerala',
    gradYear: '2027',
    experienceLevel: 'Intermediate',
    openToWorkMessage: 'Open to backend internships',
    phone: '+91 99999 00000',
    bio: 'Building apps',
    resumeUrl: 'https://cdn.example.com/cv.pdf',
    portfolioUrl: 'https://alex.dev',
    github: 'https://github.com/alex',
    linkedin: 'https://linkedin.com/in/alex',
    skills: [{ name: '  TypeScript ', level: 'advanced' }, { name: '  ', level: 'beginner' }],
    projects: [{ id: 'p1', title: 'SkillTrack', description: 'API app', tags: 'Node, React', repoUrl: 'https://github.com/a/b', liveUrl: '' }],
    certifications: [{ name: 'AWS Cloud', issuingOrganization: 'AWS', validationDate: '2026-01-10' }],
    achievements: [{ achievement: 'Hackathon Winner', year: '2025' }],
  });
  assert.equal(studentPayload.college, 'CET Trivandrum');
  assert.equal(studentPayload.course, 'B.Tech');
  assert.equal(studentPayload.branch, 'Computer Science');
  assert.equal(studentPayload.department, 'B.Tech CSE');
  assert.equal(studentPayload.location, 'Kochi, Kerala');
  assert.equal(studentPayload.graduationYear, 2027);
  assert.equal(studentPayload.experienceLevel, 'Intermediate');
  assert.equal(studentPayload.openToWorkMessage, 'Open to backend internships');
  assert.equal(studentPayload.portfolioUrl, 'https://alex.dev');
  assert.equal(studentPayload.resumeUrl, 'https://cdn.example.com/cv.pdf');
  assert.equal(studentPayload.githubUrl, 'https://github.com/alex');
  assert.equal(studentPayload.linkedinUrl, 'https://linkedin.com/in/alex');
  assert.equal(studentPayload.github, 'https://github.com/alex');
  assert.equal(studentPayload.linkedin, 'https://linkedin.com/in/alex');
  assert.deepEqual(studentPayload.skills, [{ name: 'TypeScript', level: 'advanced' }]);
  assert.deepEqual(studentPayload.projects, [
    { id: 'p1', title: 'SkillTrack', description: 'API app', tags: ['Node', 'React'], repoUrl: 'https://github.com/a/b', liveUrl: '', verified: false },
  ]);
  assert.deepEqual(studentPayload.certifications, [
    { name: 'AWS Cloud', issuingOrganization: 'AWS', validationDate: '2026-01-10' },
  ]);
  assert.deepEqual(studentPayload.achievements, [
    { achievement: 'Hackathon Winner', year: 2025 },
  ]);

  const lockedStudentPayload = buildProfileUpdatePayload('student', {
    name: 'Alex Morgan',
    gradYear: '2030',
    graduationYearLocked: true,
  });
  assert.equal(lockedStudentPayload.graduationYear, undefined);
});

test('Role Settings UI Config: Company and College roles have role-scoped tabs and payloads', () => {
  const companyConfig = getSettingsConfigForRole('company');
  assert.deepEqual(
    companyConfig.tabs.map((t) => t.id),
    ['profile', 'security', 'notifications']
  );
  const companyPayload = buildProfileUpdatePayload('company', {
    companyName: 'Acme Labs',
    tagline: 'Next-gen devtools',
    industryType: 'Software',
    companySize: '51–200',
    website: 'https://acme.dev',
    companyLinkedin: 'https://linkedin.com/company/acme',
    aboutCompany: 'We build devtools.',
    resumeUrl: 'should-not-pass',
  });
  assert.equal(companyPayload.companyProfile.companyName, 'Acme Labs');
  assert.equal(companyPayload.resumeUrl, undefined);

  const collegeConfig = getSettingsConfigForRole('college');
  assert.deepEqual(
    collegeConfig.tabs.map((t) => t.id),
    ['profile', 'security', 'notifications']
  );
  const collegePayload = buildProfileUpdatePayload('college', {
    collegeName: 'CET Placement Cell',
    collegeType: 'Autonomous',
    collegeWebsite: 'https://cet.ac.in',
    aboutCollege: 'Premier engineering institute.',
  });
  assert.equal(collegePayload.collegeProfile.collegeName, 'CET Placement Cell');
  assert.equal(collegePayload.companyProfile, undefined);

  const adminNotifPayload = buildNotificationUpdatePayload('admin', {
    securityAlerts: true,
    adminAccessRequests: false,
    verificationReviews: true,
    supportTickets: true,
    weeklyInternshipsDigest: true, // student-only, must be excluded
  });
  assert.deepEqual(adminNotifPayload, {
    notificationPreferences: {
      securityAlerts: true,
      adminAccessRequests: false,
      verificationReviews: true,
      supportTickets: true,
    },
  });
});

test('Settings Page JSX: isolates student fields behind student role and renders read-only admin email & session controls', () => {
  assert(settingsPageSource.includes('effectiveRole === "admin"'));
  assert(settingsPageSource.includes('effectiveRole === "company"'));
  assert(settingsPageSource.includes('effectiveRole === "college"'));
  assert(settingsPageSource.includes('effectiveRole === "student"'));

  // Admin email is explicitly read-only
  assert(settingsPageSource.includes('id="admin-email-readonly"'));
  assert(settingsPageSource.includes('readOnly'));

  // Student-only Resume & Privacy blocks gated strictly to student
  assert(settingsPageSource.includes('activeTab === "privacy" && effectiveRole === "student"'));
  const adminSectionStart = settingsPageSource.indexOf('{/* ADMIN PROFILE FIELDS */}');
  const companySectionStart = settingsPageSource.indexOf('{/* COMPANY PROFILE FIELDS */}');
  assert(adminSectionStart !== -1 && companySectionStart > adminSectionStart);
  const adminSection = settingsPageSource.slice(adminSectionStart, companySectionStart);
  assert(!adminSection.includes('College / University'));
  assert(!adminSection.includes('Department & Degree'));
  assert(!adminSection.includes('ResumeManager'));
  assert(!adminSection.includes('GitHub URL'));
  assert(!adminSection.includes('LinkedIn URL'));
  assert(!adminSection.includes('Bio & Career Statement'));

  // Active-session controls exist in Account & Security
  assert(settingsPageSource.includes('Active Sessions'));
  assert(settingsPageSource.includes('Sign Out Other Sessions'));
  assert(settingsPageSource.includes('Sign Out This Device'));
});

// ─────────────────────────────────────────────────────────────
// 2. SERVER-SIDE ROLE AUTHORIZATION & FIELD ISOLATION
// ─────────────────────────────────────────────────────────────

test('Server Authorization: Admin cannot update student/company/college fields, role, roleTag, or email', async (t) => {
  const originalFindById = User.findById;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;

  t.mock.method(User,'updateOne',async (filter,update) => {
    assert.equal(filter.password,adminUserDoc.password);
    assert.equal(update.$inc.authVersion,1);
    assert.deepEqual(update.$set.refreshTokens,[]);
    adminUserDoc.password = update.$set.password;
    return {modifiedCount:1};
  });
  const adminUserDoc = {
    _id: 'admin-1',
    name: 'Governance Admin',
    email: 'admin@example.test',
    role: 'admin',
    roleTag: null,
    password: await bcrypt.hash('Password@123', 10),
    save: async function () {
      return this;
    },
  };

  let updateCalled = false;
  User.findById = async () => adminUserDoc;
  User.findByIdAndUpdate = () => {
    updateCalled = true;
    return { select: async () => adminUserDoc };
  };

  t.after(() => {
    User.findById = originalFindById;
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  });

  // 1. Admin trying to write student fields -> 403
  await assert.rejects(
    () => userService.updateProfile('admin-1', { college: 'Stanford', resumeUrl: 'https://x.com/r.pdf' }),
    (err) => err.statusCode === 403
  );

  // 2. Admin trying to write student privacy preferences -> 403
  await assert.rejects(
    () => userService.updateSettings('admin-1', { privacyPreferences: { publicProfile: false } }),
    (err) => err.statusCode === 403
  );

  // 3. Admin trying to write student notification preferences -> 403
  await assert.rejects(
    () => userService.updateSettings('admin-1', { notificationPreferences: { weeklyInternshipsDigest: true } }),
    (err) => err.statusCode === 403
  );

  // 4. Admin trying to alter email -> 403
  await assert.rejects(
    () => userService.updateProfile('admin-1', { name: 'Valid Name', email: 'hijack@example.test' }),
    (err) => err.statusCode === 403
  );

  // 5. Admin trying to alter roleTag -> 403
  await assert.rejects(
    () => userService.updateProfile('admin-1', { roleTag: 'Ambassador' }),
    (err) => err.statusCode === 403
  );

  assert.equal(updateCalled, false, 'Blocked payloads must never reach findByIdAndUpdate');
});

test('Server Authorization: Admin can update settings but 2FA requires confirmation', async (t) => {
  const originalFindById = User.findById;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;

  t.mock.method(User,'updateOne',async (filter,update) => {
    assert.equal(filter.password,adminUserDoc.password);
    assert.equal(update.$inc.authVersion,1);
    assert.deepEqual(update.$set.refreshTokens,[]);
    adminUserDoc.password = update.$set.password;
    return {modifiedCount:1};
  });
  const adminUserDoc = {
    _id: 'admin-1',
    name: 'Governance Admin',
    email: 'admin@example.test',
    role: 'admin',
    password: await bcrypt.hash('OldPass@123', 10),
    save: async function () {
      return this;
    },
  };

  const capturedUpdates = [];
  User.findById = (id) => {
    const promise = Promise.resolve(id === 'admin-1' ? adminUserDoc : null);
    promise.select = async () => adminUserDoc;
    return promise;
  };
  User.findByIdAndUpdate = (id, update) => {
    capturedUpdates.push(update);
    return {
      select: async () => ({
        _id: id,
        name: update.$set.name || adminUserDoc.name,
        email: adminUserDoc.email,
        role: 'admin',
        twoFactorEnabled: update.$set.twoFactorEnabled ?? false,
      }),
    };
  };

  t.after(() => {
    User.findById = originalFindById;
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  });

  // Valid admin profile update
  const updatedProfile = await userService.updateProfile('admin-1', {
    name: 'Updated Admin Name',
    profileIcon: 'https://cdn.example.com/admin.png',
  });
  assert.equal(updatedProfile.name, 'Updated Admin Name');
  assert.equal(capturedUpdates[0].$set.profileIcon, 'https://cdn.example.com/admin.png');

  // Valid admin notifications & 2FA & password update
  const updatedSettings = await userService.updateSettings('admin-1', {
    twoFactorEnabled: true,
    currentPassword: 'OldPass@123',
    newPassword: 'NewSecure@456',
    confirmPassword: 'NewSecure@456',
    notificationPreferences: {
      securityAlerts: true,
      adminAccessRequests: true,
      verificationReviews: false,
      supportTickets: true,
    },
  });
  assert.equal(updatedSettings.twoFactorEnabled, false);
  assert.equal(capturedUpdates[1].$set.twoFactorEnabled, undefined);
  assert.equal(capturedUpdates[1].$set['notificationPreferences.verificationReviews'], false);
  assert.equal(capturedUpdates[1].$set['notificationPreferences.supportTickets'], true);
  assert.equal(await bcrypt.compare('NewSecure@456', adminUserDoc.password), true);

  // Reject mismatched confirmPassword or wrong currentPassword
  await assert.rejects(
    () =>
      userService.updateSettings('admin-1', {
        currentPassword: 'NewSecure@456',
        newPassword: 'AnotherPass@1',
        confirmPassword: 'MismatchPass@1',
      }),
    (err) => err.statusCode === 400
  );
  await assert.rejects(
    () =>
      userService.updateSettings('admin-1', {
        currentPassword: 'WrongCurrentPassword',
        newPassword: 'AnotherPass@1',
        confirmPassword: 'AnotherPass@1',
      }),
    (err) => err.statusCode === 400
  );
});

test('Server Authorization: Student, Company, and College cannot cross-update other roles or escalate privileges', async (t) => {
  const originalFindById = User.findById;
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;

  const mockUsersById = {
    'student-1': { _id: 'student-1', role: 'student', email: 's@uni.edu' },
    'company-1': { _id: 'company-1', role: 'company', email: 'hr@corp.com' },
    'college-1': { _id: 'college-1', role: 'college', email: 'tpo@inst.edu' },
  };

  User.findById = async (id) => mockUsersById[id] || null;
  User.findByIdAndUpdate = () => ({
    select: async () => ({ success: true }),
  });

  t.after(() => {
    User.findById = originalFindById;
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  });

  // Student cannot escalate to admin or alter companyProfile
  await assert.rejects(
    () => userService.updateProfile('student-1', { role: 'admin' }),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () => userService.updateProfile('student-1', { companyProfile: { companyName: 'FakeCorp' } }),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () => userService.updateSettings('student-1', { notificationPreferences: { adminAccessRequests: true } }),
    (err) => err.statusCode === 403
  );

  // Company cannot alter student resume/college or self-verify companyProfile.isVerified
  await assert.rejects(
    () => userService.updateProfile('company-1', { college: 'MIT', resumeUrl: 'x.pdf' }),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () => userService.updateProfile('company-1', { companyProfile: { isVerified: true } }),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () => userService.updateSettings('company-1', { privacyPreferences: { publicProfile: true } }),
    (err) => err.statusCode === 403
  );

  // College cannot alter companyProfile or student resume
  await assert.rejects(
    () => userService.updateProfile('college-1', { companyProfile: { tagline: 'Hack' } }),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () => userService.updateProfile('college-1', { resumeUrl: 'https://x.com/cv.pdf' }),
    (err) => err.statusCode === 403
  );

  // Controller passes req.user.role cleanly to enforce authorization
  let nextErr = null;
  await userController.updateSettings(
    {
      user: { id: 'company-1', role: 'company' },
      body: { privacyPreferences: { publicProfile: false } },
    },
    createMockResponse(),
    (err) => {
      nextErr = err;
    }
  );
  assert.equal(nextErr?.statusCode, 403);
});

// ─────────────────────────────────────────────────────────────
// 3. SANITIZATION & ACTIVE SESSION CONTROLS
// ─────────────────────────────────────────────────────────────

test('Security & Sessions: getMe sanitizes sensitive fields and returns activeSessionCount; logoutAll revokes sessions', async (t) => {
  const originalFindById = User.findById;

  const futureDate = new Date(Date.now() + 3600_000);
  const expiredDate = new Date(Date.now() - 3600_000);
  const dbAdmin = {
    _id: 'admin-99',
    name: 'Sec Admin',
    email: 'sec@admin.test',
    role: 'admin',
    password: 'hashed-secret-password',
    emailVerificationOtp: '123456',
    passwordResetOtp: '654321',
    refreshTokens: [
      { token: 'rt-current', expiresAt: futureDate },
      { token: 'rt-other-device', expiresAt: futureDate },
      { token: 'rt-expired', expiresAt: expiredDate },
    ],
    save: async function () {
      return this;
    },
    toObject: function () {
      return { ...this };
    },
  };

  User.findById = (id) => {
    const doc = id === 'admin-99' ? dbAdmin : null;
    const promise = Promise.resolve(doc);
    promise.select = async () => doc;
    return promise;
  };

  t.after(() => {
    User.findById = originalFindById;
  });

  // 1. authController.getMe strips secrets & includes numeric activeSessionCount
  const resMe = createMockResponse();
  await authController.getMe({ user: { id: 'admin-99', role: 'admin' } }, resMe, (err) => {
    throw err;
  });
  assert.equal(resMe.statusCode, 200);
  assert.equal(resMe.body.data.password, undefined);
  assert.equal(resMe.body.data.refreshTokens, undefined);
  assert.equal(resMe.body.data.emailVerificationOtp, undefined);
  assert.equal(resMe.body.data.passwordResetOtp, undefined);
  assert.equal(resMe.body.data.activeSessionCount, 2);

  t.mock.method(User,'findByIdAndUpdate',async (id,update) => {
    assert.equal(id,dbAdmin._id);
    if (update.$pull) {
      const {digest} = await import('../api/src/services/sessions.js');
      dbAdmin.refreshTokens = dbAdmin.refreshTokens.filter(s => digest(s.token) === update.$pull.refreshTokens.token.$ne);
    } else dbAdmin.refreshTokens = update.$set.refreshTokens;
    return dbAdmin;
  });
  // 2. authController.logoutAll with keepCurrent: true preserves only current token
  const resOther = createMockResponse();
  await authController.logoutAll(
    {
      user: { id: 'admin-99', role: 'admin' },
      body: { keepCurrent: true, currentRefreshToken: 'rt-current' },
      headers: {},
    },
    resOther,
    (err) => {
      throw err;
    }
  );
  assert.equal(resOther.statusCode, 200);
  assert.equal(resOther.body.data.activeSessionCount, 1);
  assert.deepEqual(
    dbAdmin.refreshTokens.map((t) => t.token),
    ['rt-current']
  );

  // 3. authController.logoutAll with keepCurrent: false revokes all remaining sessions
  const resAll = createMockResponse();
  await authController.logoutAll(
    {
      user: { id: 'admin-99', role: 'admin' },
      body: { keepCurrent: false },
      headers: {},
    },
    resAll,
    (err) => {
      throw err;
    }
  );
  assert.equal(resAll.statusCode, 200);
  assert.equal(resAll.body.data.activeSessionCount, 0);
  assert.equal(dbAdmin.refreshTokens.length, 0);
});

test('Student Settings Interests: parses comma-separated values, trims whitespace, ignores empty entries, and persists on User model', () => {
  assert.ok(User.schema.paths.interests, 'User schema must include interests array field');

  assert.deepEqual(
    parseCommaSeparatedInterests(' Machine Learning ,  , Cloud Systems , , Web Dev , '),
    ['Machine Learning', 'Cloud Systems', 'Web Dev']
  );
  assert.equal(
    formatInterestsInput(['Machine Learning', 'Cloud Systems']),
    'Machine Learning, Cloud Systems'
  );

  const payload = buildProfileUpdatePayload('student', {
    name: 'Dev Student',
    interests: '  AI  , , Distributed Systems,  UI/UX  , ',
  });
  assert.deepEqual(payload.interests, ['AI', 'Distributed Systems', 'UI/UX']);

  const sanitizedFromArray = sanitizeProfileUpdate({
    interests: [' Robotics ', '  ', '', 'Embedded Systems  '],
  });
  assert.deepEqual(sanitizedFromArray.interests, ['Robotics', 'Embedded Systems']);

  const sanitizedFromString = sanitizeProfileUpdate({
    interests: '  Security,  , DevOps , ',
  });
  assert.deepEqual(sanitizedFromString.interests, ['Security', 'DevOps']);

  // Allowed for students, rejected for non-student roles
  assert.doesNotThrow(() =>
    validateRoleSettingsPayload('student', { interests: ['AI', 'Systems'] }, { role: 'student' })
  );
  assert.throws(
    () => validateRoleSettingsPayload('company', { interests: ['AI'] }, { role: 'company' }),
    (err) => err.statusCode === 403
  );

  const roleSettingsConfigSource = fs.readFileSync(
    path.resolve(__dirname, '../web/src/features/settings/roleSettingsConfig.mjs'),
    'utf-8'
  );
  assert.ok(settingsPageSource.includes('id="settings-student-interests"'));
  assert.ok(settingsPageSource.includes('mapUserToSettingsProfile('));
  assert.ok(roleSettingsConfigSource.includes('interests: formatInterestsInput(user.interests)'));
});

test('Student Experience Level: exposes student-relevant options, accepts them in validator & schema, and preserves legacy stored values', async () => {
  assert.deepEqual(STUDENT_EXPERIENCE_LEVELS, SERVER_STUDENT_EXPERIENCE_LEVELS);
  for (const option of [
    'Fresher',
    'Freelancer',
    'Personal Projects',
    'Internship Experience',
    'Entry-level',
    'Experienced',
  ]) {
    assert.ok(STUDENT_EXPERIENCE_LEVELS.includes(option), `Expected ${option} in STUDENT_EXPERIENCE_LEVELS`);
  }
  assert.equal(STUDENT_EXPERIENCE_LEVELS.includes('Beginner'), false);
  assert.equal(STUDENT_EXPERIENCE_LEVELS.includes('Intermediate'), false);

  // Settings UI renders STUDENT_EXPERIENCE_LEVELS and preserves legacy stored values
  assert.ok(settingsPageSource.includes('STUDENT_EXPERIENCE_LEVELS.map'));
  assert.ok(settingsPageSource.includes('!STUDENT_EXPERIENCE_LEVELS.includes(profile.experienceLevel)'));

  // Validator + Mongoose schema accept new options and legacy values ('Beginner', 'Intermediate'), rejecting unknown
  for (const validVal of ['Fresher', 'Personal Projects', 'Internship Experience', 'Entry-level', 'Experienced', 'Beginner', 'Intermediate', '']) {
    let passed = false;
    const res = createMockResponse();
    validateProfileUpdate({ body: { name: 'Student', experienceLevel: validVal } }, res, () => {
      passed = true;
    });
    assert.equal(passed, true, `validateProfileUpdate should accept "${validVal}"`);

    const userDoc = new User({ name: 'Student', email: 'exp@uni.edu', password: 'hash', role:'student',roles:['student'],accountType:'individual', experienceLevel: validVal });
    await userDoc.validate();
  }

  let rejected = false;
  const badRes = {
    statusCode: 200,
    status(c) { this.statusCode = c; return this; },
    json() { rejected = true; },
  };
  let nextCalled = false;
  validateProfileUpdate({ body: { name: 'Student', experienceLevel: 'InvalidTier' } }, badRes, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(rejected, true);
  assert.equal(badRes.statusCode, 400);
});

test('Student Profile Save & Reload: skills, projects, certifications, achievements, interests, experienceLevel persist and yield 100% completion', async (t) => {
  const apiClientSource = fs.readFileSync(
    path.resolve(__dirname, '../web/src/services/apiClient.js'),
    'utf-8'
  );
  assert.ok(apiClientSource.includes('cache: "no-store"'));

  // URL normalization handles bare domains & blocks javascript:
  assert.deepEqual(normalizeOptionalWebUrl('github.com/student/repo', 'Repository URL'), {
    isValid: true,
    value: 'https://github.com/student/repo',
  });
  assert.equal(normalizeOptionalWebUrl('javascript:alert(1)', 'Portfolio URL').isValid, false);

  const origFindById = User.findById;
  const origFindByIdAndUpdate = User.findByIdAndUpdate;

  let storedUser = {
    _id: 'stu-persist-1',
    name: 'Dev Student',
    username: 'devstudent',
    email: 'dev@uni.edu',
    phone: '+91 9876543210',
    role: 'student',
    profileIcon: '/uploads/avatars/dev.png',
    resumeUrl: '/uploads/resumes/dev.pdf',
    completionPercentage: 30,
    skills: [],
    interests: [],
    projects: [],
    certifications: [],
    achievements: [],
  };

  const wrapUserDoc = (obj) => ({
    ...obj,
    toObject: () => ({ ...obj }),
    save: async function () {
      storedUser = { ...obj };
      return this;
    },
  });

  User.findById = (id) => {
    const doc = id === storedUser._id ? wrapUserDoc(storedUser) : null;
    const promise = Promise.resolve(doc);
    promise.select = async () => doc;
    return promise;
  };
  User.findByIdAndUpdate = (id, update) => {
    if (id === storedUser._id && update?.$set) {
      storedUser = { ...storedUser, ...update.$set };
    }
    const updatedDoc = wrapUserDoc(storedUser);
    return {
      select: async () => updatedDoc,
    };
  };

  t.after(() => {
    User.findById = origFindById;
    User.findByIdAndUpdate = origFindByIdAndUpdate;
  });

  const payload = buildProfileUpdatePayload('student', {
    name: 'Dev Student',
    headline: 'Backend Developer',
    college: 'IIIT',
    course: 'B.Tech',
    branch: 'CSE',
    location: 'Kochi',
    gradYear: '2027',
    experienceLevel: 'Internship Experience',
    phone: '+91 9876543210',
    bio: 'Passionate backend student developer',
    openToWorkMessage: '',
    portfolioUrl: '',
    github: '',
    linkedin: '',
    interests: ' Systems ,  , AI , Cloud , ',
    skills: [{ name: 'Node.js', level: 'Intermediate' }],
    projects: [
      {
        id: 'proj-1',
        title: 'CampusAPI',
        description: 'Fast REST API',
        tags: 'Node, MongoDB',
        repoUrl: 'github.com/student/campus-api',
        liveUrl: '',
      },
    ],
    certifications: [
      { name: 'Node Certified', issuingOrganization: 'OpenJS', validationDate: '2026-02-15' },
    ],
    achievements: [{ achievement: 'Hackathon Finalist', year: '2025' }],
  });

  let validated = false;
  const req = { body: structuredClone(payload) };
  validateProfileUpdate(req, createMockResponse(), () => {
    validated = true;
  });
  assert.equal(validated, true);

  const saved = await userService.updateProfile(storedUser._id, req.body, { actorRole: 'student' });
  assert.equal(saved.completionPercentage, 100);
  assert.equal(saved.experienceLevel, 'Internship Experience');
  assert.deepEqual(saved.interests, ['Systems', 'AI', 'Cloud']);
  assert.deepEqual(saved.skills, [{ name: 'Node.js', level: 'intermediate' }]);
  assert.equal(saved.projects[0].title, 'CampusAPI');
  assert.equal(saved.projects[0].repoUrl, 'https://github.com/student/campus-api');
  assert.equal(saved.certifications[0].name, 'Node Certified');
  assert.equal(saved.achievements[0].achievement, 'Hackathon Finalist');

  // Reopen Settings / Profile via GET /auth/me equivalent
  const reloaded = await userService.getCurrentUserById(storedUser._id);
  assert.equal(reloaded.completionPercentage, 100);
  assert.deepEqual(getMissingStudentProfileFields(reloaded), []);

  const hydratedSettings = mapUserToSettingsProfile(reloaded, {
    countryCode: '+91',
    phoneNumber: '9876543210',
  });
  assert.equal(hydratedSettings.experienceLevel, 'Internship Experience');
  assert.equal(hydratedSettings.interests, 'Systems, AI, Cloud');
  assert.deepEqual(hydratedSettings.skills, [{ name: 'Node.js', level: 'intermediate' }]);
  assert.equal(hydratedSettings.projects[0].title, 'CampusAPI');
  assert.equal(hydratedSettings.projects[0].tags, 'Node, MongoDB');
  assert.equal(hydratedSettings.certifications[0].name, 'Node Certified');
  assert.equal(hydratedSettings.certifications[0].validationDate, '2026-02-15');
  assert.equal(hydratedSettings.achievements[0].achievement, 'Hackathon Finalist');
  assert.equal(hydratedSettings.achievements[0].year, '2025');
});

test('Full HTTP Express Round-Trip: PUT /api/auth/me -> DB -> GET /api/auth/me preserves all student scalar, link, list, and media fields', async (t) => {
  const storedUser = new User({ accountType:'individual',roles:['student'],
    role: 'student',
    name: 'Initial Student',
    username: 'initialstudent',
    email: 'roundtrip.student@example.com',
    phone: '+91 9876543210',
    password: 'HashedPassword123!',
    college: 'Model Engineering College',
    graduationYear: 2027,
    graduationYearVerified: true,
    collegeIdVerified: true,
    studentVerificationStatus: 'approved',
    profileIcon: '/uploads/avatars/student-avatar.png',
    resumeUrl: '/uploads/resumes/student-resume.pdf',
  });

  const makeQuery = (fn) => (...args) => {
    const query = {
      select() { return query; },
      then(resolve, reject) { return Promise.resolve().then(() => fn(...args)).then(resolve, reject); },
    };
    return query;
  };

  const origFindById = User.findById;
  const origFindByIdAndUpdate = User.findByIdAndUpdate;
  User.findById = makeQuery(() => storedUser);
  User.findByIdAndUpdate = makeQuery(async (_id, update) => {
    const flat = update?.$set || update || {};
    const candidate = new User({ ...storedUser.toObject(), ...flat, password: 'HashedPassword123!' });
    await candidate.validate();
    Object.assign(storedUser, flat);
    return storedUser;
  });
  storedUser.save = async function () {
    await this.validate();
    return this;
  };

  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use(noSqlSanitizer);
  app.use(xssSanitizer);
  app.use(hppProtection);
  app.use('/api/auth', authRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  t.after(() => {
    server.close();
    User.findById = origFindById;
    User.findByIdAndUpdate = origFindByIdAndUpdate;
  });

  const token = stubSessions(t)(String(storedUser._id),'student');

  // Even when a verified student payload includes the unchanged graduationYear, save must succeed
  const formState = {
    name: 'Asha Student',
    headline: 'Full-Stack & Systems Engineer',
    phone: '+91 9876543210',
    location: 'Kochi, Kerala',
    college: 'Model Engineering College',
    course: 'B.Tech',
    branch: 'Computer Science',
    department: 'Computer Science',
    gradYear: '2027',
    graduationYear: 2027,
    graduationYearLocked: false,
    experienceLevel: 'Personal Projects',
    openToWorkMessage: 'Seeking backend internships',
    bio: 'Building resilient distributed APIs & React UIs.',
    github: 'github.com/asha-dev',
    portfolioUrl: 'asha.dev',
    linkedin: 'linkedin.com/in/asha-dev',
    interests: ' Systems , AI ,  , Open Source ',
    skills: [
      { name: 'Node.js', level: 'Advanced' },
      { name: 'TypeScript', level: 'Intermediate' },
    ],
    projects: [
      {
        id: 'p-1',
        title: 'SkillBridge',
        description: 'Peer mentoring & portfolio workspace',
        tags: 'Next.js, Express, MongoDB',
        repoUrl: 'github.com/asha-dev/skillbridge',
        liveUrl: 'skillbridge.example.com',
      },
    ],
    certifications: [
      { name: 'AWS Cloud Practitioner', issuingOrganization: 'AWS', validationDate: '2026-01-15' },
    ],
    achievements: [{ achievement: 'SIH Finalist', year: '2025' }],
  };

  const payload = buildProfileUpdatePayload('student', formState);
  const putRes = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const putJson = await putRes.json();
  assert.equal(putRes.status, 200);
  assert.equal(putJson.success, true);

  const afterSave = mapUserToSettingsProfile(putJson.data, {
    countryCode: '+91',
    phoneNumber: '9876543210',
  });
  assert.equal(afterSave.headline, 'Full-Stack & Systems Engineer');
  assert.equal(afterSave.location, 'Kochi, Kerala');
  assert.equal(afterSave.course, 'B.Tech');
  assert.equal(afterSave.branch, 'Computer Science');
  assert.equal(afterSave.gradYear, '2027');
  assert.equal(afterSave.experienceLevel, 'Personal Projects');
  assert.equal(afterSave.openToWorkMessage, 'Seeking backend internships');
  assert.equal(afterSave.bio, 'Building resilient distributed APIs & React UIs.');
  assert.equal(afterSave.github, 'https://github.com/asha-dev');
  assert.equal(afterSave.portfolioUrl, 'https://asha.dev');
  assert.equal(afterSave.linkedin, 'https://linkedin.com/in/asha-dev');
  assert.equal(afterSave.interests, 'Systems, AI, Open Source');
  assert.deepEqual(afterSave.skills, [
    { name: 'Node.js', level: 'advanced' },
    { name: 'TypeScript', level: 'intermediate' },
  ]);
  assert.equal(afterSave.projects[0].title, 'SkillBridge');
  assert.equal(afterSave.projects[0].tags, 'Next.js, Express, MongoDB');
  assert.equal(afterSave.certifications[0].validationDate, '2026-01-15');
  assert.equal(afterSave.achievements[0].year, '2025');
  assert.equal(afterSave.profileIcon, '/uploads/avatars/student-avatar.png');
  assert.equal(afterSave.resumeUrl, '/uploads/resumes/student-resume.pdf');

  // Reopen Settings: GET /api/auth/me must return the exact persisted data
  const getRes = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const getJson = await getRes.json();
  assert.equal(getRes.status, 200);
  assert.equal(getJson.success, true);

  const reloaded = mapUserToSettingsProfile(getJson.data, {
    countryCode: '+91',
    phoneNumber: '9876543210',
  });
  assert.deepEqual(reloaded, afterSave);

  // Student with all required fields + valid PDF resume reaches 100% WITHOUT bio, interests, skills, projects, certifications, or achievements
  const withoutOptionalListsPayload = buildProfileUpdatePayload('student', {
    ...formState,
    bio: '',
    interests: '',
    openToWorkMessage: '',
    portfolioUrl: '',
    github: '',
    linkedin: '',
    skills: [],
    projects: [],
    certifications: [],
    achievements: [],
  });
  const withoutListsRes = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(withoutOptionalListsPayload),
  });
  const withoutListsJson = await withoutListsRes.json();
  assert.equal(withoutListsRes.status, 200);
  assert.equal(withoutListsJson.data.completionPercentage, 100);
  assert.deepEqual(getMissingStudentProfileFields(withoutListsJson.data), []);

  // Missing or non-PDF resume prevents 100% completion
  storedUser.resumeUrl = '/uploads/resumes/legacy.docx';
  const legacyResumeReload = await userService.getCurrentUserById(storedUser._id);
  assert.equal(legacyResumeReload.completionPercentage, 85);
  assert.deepEqual(getMissingStudentProfileFields(legacyResumeReload), ['Resume']);
  storedUser.resumeUrl = '/uploads/resumes/student-resume.pdf';

  // Trying to modify or clear a verified graduation year must still fail with 403
  const modifyRes = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ headline: 'Tamper Attempt', graduationYear: 2030 }),
  });
  assert.equal(modifyRes.status, 403);

  const clearRes = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ headline: 'Clear Attempt', graduationYear: '' }),
  });
  assert.equal(clearRes.status, 403);
});

test('Settings UI & mapper contracts: confirmed server state only, visible load errors, no tags/department corruption', () => {
  // Mapper preserves string tags and does not leak course into department
  const mapped = mapUserToSettingsProfile({
    course: 'B.Tech',
    branch: '',
    projects: [{ title: 'P1', tags: 'React, Node' }],
  });
  assert.equal(mapped.department, '');
  assert.equal(mapped.projects[0].tags, 'React, Node');

  const built = buildProfileUpdatePayload('student', {
    name: 'Student',
    achievements: [{ achievement: 'Winner', year: 'not-a-year' }],
  });
  assert.equal(built.achievements[0].year, null);

  // Settings page loads directly from /auth/me with explicit error + retry handling
  assert.match(settingsPageSource, /await apiRequest\("\/auth\/me", "GET"\)/);
  assert.match(settingsPageSource, /profileLoadError/);
  assert.match(settingsPageSource, /Unable to load profile settings/);

  // Settings page refuses to fake success or update cached state unless server returns confirmed data
  assert.match(
    settingsPageSource,
    /if \(!res \|\| res\.success !== true \|\| !savedUser \|\| typeof savedUser !== "object"\)/
  );
  assert.doesNotMatch(settingsPageSource, /syncCachedUser\(savedUser \|\| payload\)/);
  assert.match(settingsPageSource, /setProfile\(\(current\) => \(\{\s*\.\.\.current,\s*name: e\.target\.value\s*\}\)\)/);
  assert.match(settingsPageSource, /statusRes\.data\.graduationYearVerified \|\|\s*statusRes\.data\.status === "approved" \|\|\s*lockedFromUser/);
});
