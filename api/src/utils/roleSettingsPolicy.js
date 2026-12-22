/**
 * Server-side role policy for profile & account settings updates.
 * Prevents horizontal/cross-role field tampering and privilege escalation.
 */

import {
  evaluateStudentEligibility,
  normalizeStudentVerificationStatus,
} from './studentVerificationPolicy.js';

export const SUPPORTED_ACCOUNT_ROLES = ['student', 'company', 'college', 'admin'];

export const IMMUTABLE_GOVERNANCE_FIELDS = new Set([
  '_id',
  'id',
  'roles', 'accountType', 'authVersion', 'accountStatus', 'activeRole', 'ambassadorStatus',
  'roleTag',
  'emailVerified',
  'collegeIdVerified',
  'collegeIdVerifiedAt',
  'studentVerificationStatus',
  'graduationYearVerified',
  'graduationYearVerifiedAt',
  'graduationYearVerifiedBy',
  'pendingVerificationActionCount',
  'collegeIdDocument',
  'collegeIdDocumentFileId',
  'verificationExpiresAt',
  'reputationScore',
  'topPercentile',
  'completionPercentage',
  'refreshTokens',
  'emailVerificationOtp',
  'emailVerificationOtpExpires',
  'passwordResetOtp',
  'passwordResetOtpExpires',
  'createdAt',
  'updatedAt',
]);

export const ROLE_NOTIFICATION_PREF_KEYS = {
  student: new Set([
    'applicationUpdates',
    'recruiterMessages',
    'weeklyInternshipsDigest',
    'marketingEmails',
    'securityAlerts',
  ]),
  company: new Set([
    'applicationUpdates',
    'recruiterMessages',
    'securityAlerts',
    'marketingEmails',
  ]),
  college: new Set([
    'applicationUpdates',
    'verificationReviews',
    'securityAlerts',
    'marketingEmails',
  ]),
  admin: new Set([
    'securityAlerts',
    'adminAccessRequests',
    'verificationReviews',
    'supportTickets',
  ]),
};

export const ROLE_PROFILE_ALLOWED_FIELDS = {
  student: new Set([
    'name',
    'username',
    'profileIcon',
    'twoFactorEnabled',
    'currentPassword',
    'newPassword',
    'confirmPassword',
    'passwords',
    'notificationPreferences',
    'privacyPreferences',
    'headline',
    'bio',
    'about',
    'location',
    'phone',
    'dob',
    'college',
    'collegeName',
    'course',
    'branch',
    'department',
    'graduationYear',
    'gradYear',
    'experienceLevel',
    'collegeId',
    'skills',
    'primarySkills',
    'interests',
    'projects',
    'certifications',
    'achievements',
    'resumeUrl',
    'resumeFileId',
    'profilePhotoFaceVerified',
    'portfolioUrl',
    'githubUrl',
    'github',
    'linkedinUrl',
    'linkedin',
    'openToWorkMessage',
  ]),
  company: new Set([
    'name',
    'username',
    'companyName',
    'profileIcon',
    'twoFactorEnabled',
    'currentPassword',
    'newPassword',
    'confirmPassword',
    'passwords',
    'notificationPreferences',
    'headline',
    'bio',
    'about',
    'location',
    'phone',
    'companyProfile',
    'logo',
    'backgroundImage',
    'tagline',
    'aboutCompany',
    'industryType',
    'website',
    'linkedin',
    'establishedYear',
    'establishmentYear',
    'companySize',
    'teamSize',
  ]),
  college: new Set([
    'name',
    'profileIcon',
    'twoFactorEnabled',
    'currentPassword',
    'newPassword',
    'confirmPassword',
    'passwords',
    'notificationPreferences',
    'headline',
    'bio',
    'about',
    'location',
    'phone',
    'collegeProfile',
    'collegeName',
    'website',
    'linkedin',
  ]),
  admin: new Set([
    'name',
    'profileIcon',
    'twoFactorEnabled',
    'currentPassword',
    'newPassword',
    'confirmPassword',
    'passwords',
    'notificationPreferences',
  ]),
};

export const ALLOWED_COMPANY_SUBFIELDS = new Set([
  'companyName',
  'logo',
  'logoFileId',
  'backgroundImage',
  'tagline',
  'aboutCompany',
  'establishedYear',
  'industryType',
  'companySize',
  'website',
  'linkedin',
]);

export const ALLOWED_COLLEGE_SUBFIELDS = new Set([
  'collegeName',
  'aboutCollege',
  'establishedYear',
  'collegeType',
  'pincode',
  'departments',
  'courses',
  'numberOfStudents',
  'numberOfDepartments',
  'placementRate',
  'studentsPlaced',
  'companiesVisited',
  'highestPackage',
  'averagePackage',
  'internshipParticipation',
  'website',
  'linkedin',
]);

export const ALLOWED_PRIVACY_SUBFIELDS = new Set([
  'publicProfile',
  'showScoresToRecruiters',
  'allowDirectMessages',
  'showPhoneNumber',
  'showPhoneInPortfolio',
  'showResumeInPortfolio',
]);

function createForbiddenError(message) {
  const error = new Error(message);
  error.statusCode = 403;
  error.code = 'ROLE_SETTINGS_FORBIDDEN';
  return error;
}

/**
 * Determine whether an authenticated student account has an admin-locked graduation year.
 */
export function isVerifiedGraduationYearLocked(existingUser) {
  return Boolean(
    existingUser?.graduationYearVerified === true ||
      existingUser?.collegeIdVerified === true ||
      normalizeStudentVerificationStatus(existingUser) === 'approved'
  );
}

/**
 * Return true when a verified student payload attempts to alter or clear their confirmed graduation year.
 */
export function isModifyingVerifiedGraduationYear(data = {}, existingUser = null) {
  if (!isVerifiedGraduationYearLocked(existingUser)) return false;

  const hasGraduationYear = data.graduationYear !== undefined;
  const hasGradYear = data.gradYear !== undefined;
  if (!hasGraduationYear && !hasGradYear) return false;

  const submittedValues = [];
  if (hasGraduationYear) submittedValues.push(data.graduationYear);
  if (hasGradYear) submittedValues.push(data.gradYear);

  const existingYear =
    existingUser?.graduationYear !== undefined &&
    existingUser?.graduationYear !== null &&
    existingUser?.graduationYear !== ''
      ? Number(existingUser.graduationYear)
      : null;

  for (const rawValue of submittedValues) {
    if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
      if (existingYear !== null) return true;
      continue;
    }
    const numeric = Number(rawValue);
    if (!Number.isInteger(numeric) || existingYear === null || numeric !== existingYear) {
      return true;
    }
  }

  return false;
}

/**
 * Validate incoming profile/settings update payload against the user's real role.
 * Throws a 403 error if immutable governance fields or another role's fields are supplied.
 */
export function validateRoleSettingsPayload(actorRole, data = {}, existingUser = null) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    const error = new Error('Invalid settings payload');
    error.statusCode = 400;
    throw error;
  }

  const normalizedRole = actorRole ? String(actorRole).trim().toLowerCase() : null;

  // Reject attempts to alter role or governance attributes
  if (data.role !== undefined) {
    const submittedRole = String(data.role).trim().toLowerCase();
    if (!normalizedRole || submittedRole !== normalizedRole) {
      throw createForbiddenError('Forbidden: account role cannot be modified via settings');
    }
  }

  for (const key of Object.keys(data)) {
    if (IMMUTABLE_GOVERNANCE_FIELDS.has(key)) {
      throw createForbiddenError(`Forbidden: "${key}" cannot be modified via account settings`);
    }
  }

  // Reject unverified email changes (email is read-only without a dedicated verification flow)
  if (data.email !== undefined && existingUser?.email) {
    const submittedEmail = String(data.email).trim().toLowerCase();
    const currentEmail = String(existingUser.email).trim().toLowerCase();
    if (submittedEmail && submittedEmail !== currentEmail) {
      throw createForbiddenError('Forbidden: account email cannot be changed directly');
    }
  }

  // Enforce nested verification lock on companyProfile / collegeProfile
  if (data.companyProfile && typeof data.companyProfile === 'object') {
    for (const subKey of Object.keys(data.companyProfile)) {
      if (!ALLOWED_COMPANY_SUBFIELDS.has(subKey)) {
        throw createForbiddenError(
          `Forbidden: companyProfile.${subKey} cannot be modified via settings`
        );
      }
    }
  }

  if (data.collegeProfile && typeof data.collegeProfile === 'object') {
    for (const subKey of Object.keys(data.collegeProfile)) {
      if (!ALLOWED_COLLEGE_SUBFIELDS.has(subKey)) {
        throw createForbiddenError(
          `Forbidden: collegeProfile.${subKey} cannot be modified via settings`
        );
      }
    }
  }

  if (!normalizedRole) {
    return;
  }

  if (
    normalizedRole === 'student' &&
    isModifyingVerifiedGraduationYear(data, existingUser)
  ) {
    throw createForbiddenError(
      'Forbidden: verified graduation year cannot be modified after administrator confirmation'
    );
  }

  if (!SUPPORTED_ACCOUNT_ROLES.includes(normalizedRole)) {
    throw createForbiddenError(`Forbidden: unsupported account role "${normalizedRole}"`);
  }

  const allowedTopFields = ROLE_PROFILE_ALLOWED_FIELDS[normalizedRole];
  const disallowedFields = [];

  for (const key of Object.keys(data)) {
    // Allow inert client-side identifiers matching current account context (role already verified above)
    if (key === 'role' || key === 'email') continue;

    // Ignore ProfileSetup wrapper keys only for onboarding roles (not admin)
    if (normalizedRole !== 'admin' && (key === 'profile' || key === 'sections')) continue;

    if (!allowedTopFields.has(key)) {
      disallowedFields.push(key);
    }
  }

  if (disallowedFields.length > 0) {
    throw createForbiddenError(
      `Forbidden: fields not permitted for ${normalizedRole} account: ${disallowedFields.join(', ')}`
    );
  }

  // Validate role-scoped notification preferences keys
  if (data.notificationPreferences !== undefined) {
    if (
      !data.notificationPreferences ||
      typeof data.notificationPreferences !== 'object' ||
      Array.isArray(data.notificationPreferences)
    ) {
      const error = new Error('Invalid notificationPreferences payload');
      error.statusCode = 400;
      throw error;
    }

    const allowedNotifKeys = ROLE_NOTIFICATION_PREF_KEYS[normalizedRole];
    const invalidNotifKeys = Object.keys(data.notificationPreferences).filter(
      (k) => !allowedNotifKeys.has(k)
    );

    if (invalidNotifKeys.length > 0) {
      throw createForbiddenError(
        `Forbidden: notification preferences not permitted for ${normalizedRole}: ${invalidNotifKeys.join(', ')}`
      );
    }
  }

  // Validate privacyPreferences (student-only)
  if (data.privacyPreferences !== undefined) {
    if (normalizedRole !== 'student') {
      throw createForbiddenError(
        `Forbidden: privacyPreferences is only available for student accounts`
      );
    }
    if (
      !data.privacyPreferences ||
      typeof data.privacyPreferences !== 'object' ||
      Array.isArray(data.privacyPreferences)
    ) {
      const error = new Error('Invalid privacyPreferences payload');
      error.statusCode = 400;
      throw error;
    }
    const invalidPrivacyKeys = Object.keys(data.privacyPreferences).filter(
      (k) => !ALLOWED_PRIVACY_SUBFIELDS.has(k)
    );
    if (invalidPrivacyKeys.length > 0) {
      throw createForbiddenError(
        `Forbidden: unsupported privacy setting(s): ${invalidPrivacyKeys.join(', ')}`
      );
    }
  }
}

/**
 * Strip sensitive security fields and compute safe activeSessionCount when requested.
 */
export function sanitizeUserForClient(userDoc, { includeSessionCount = false } = {}) {
  if (!userDoc) return null;
  const obj = typeof userDoc.toObject === 'function' ? userDoc.toObject() : { ...userDoc };

  if (includeSessionCount && Array.isArray(obj.refreshTokens)) {
    const now = new Date();
    obj.activeSessionCount = obj.refreshTokens.filter(
      (t) => t?.expiresAt && new Date(t.expiresAt) > now
    ).length;
  }

  const hasCollegeIdDocument = Boolean(obj.collegeIdDocumentFileId || obj.collegeIdDocument);
  if (String(obj.role || '').toLowerCase() === 'student') {
    obj.hasCollegeIdDocument = hasCollegeIdDocument;
    obj.studentVerificationStatus = normalizeStudentVerificationStatus(obj);
    obj.collegeIdVerified = Boolean(obj.collegeIdVerified);
    obj.graduationYearVerified = Boolean(obj.graduationYearVerified);
    obj.studentEligibility = evaluateStudentEligibility(obj);
  }

  delete obj.googleSubject;
  delete obj.authVersion;
  delete obj.twoFactorConfirmedAt;
  delete obj.password;
  delete obj.refreshTokens;
  delete obj.emailVerificationOtp;
  delete obj.emailVerificationOtpExpires;
  delete obj.passwordResetOtp;
  delete obj.passwordResetOtpExpires;
  delete obj.collegeId;
  delete obj.collegeIdVerified;
  delete obj.collegeIdVerifiedAt;
  delete obj.collegeIdDocument;
  delete obj.collegeIdDocumentFileId;

  return obj;
}
