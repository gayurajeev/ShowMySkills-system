import {
  calculateProfileCompletion,
  getMissingStudentProfileFields,
} from './profileCompletion.js';

export const PENDING_DISCOVERY_ACTION_LIMIT = 5;

export const STUDENT_VERIFICATION_STATUSES = Object.freeze([
  'not_submitted',
  'pending',
  'on_hold',
  'approved',
  'rejected',
]);

export const VERIFICATION_REQUEST_STATUSES = Object.freeze([
  'pending',
  'on_hold',
  'approved',
  'rejected',
]);

export const MIN_GRADUATION_YEAR = 1900;
export const MAX_GRADUATION_YEAR = 2200;

export function parseGraduationYear(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return null;
  if (parsed < MIN_GRADUATION_YEAR || parsed > MAX_GRADUATION_YEAR) return null;
  return parsed;
}

/**
 * Students remain eligible while graduationYear >= current calendar year.
 * Centralizing this rule keeps eligibility easy to refine if term-level rules change.
 */
export function hasGraduationYearPassed(graduationYear, referenceDate = new Date()) {
  const year = parseGraduationYear(graduationYear);
  if (year === null) return false;
  return year < referenceDate.getFullYear();
}

export function normalizeStudentVerificationStatus(user, latestRequest = null) {
  if (!user) return 'not_submitted';
  if (user.collegeIdVerified === true) return 'approved';

  const explicit = String(user.studentVerificationStatus || '').trim().toLowerCase();
  if (STUDENT_VERIFICATION_STATUSES.includes(explicit) && explicit !== 'not_submitted') {
    return explicit;
  }

  const reqStatus = String(latestRequest?.status || '').trim().toLowerCase();
  if (['pending', 'on_hold', 'approved', 'rejected'].includes(reqStatus)) {
    return reqStatus;
  }

  if (user.collegeIdDocument || user.collegeIdDocumentFileId) {
    return 'pending';
  }

  return 'not_submitted';
}

export function canResubmitStudentVerification(status, latestRequest = null) {
  const normalized = String(status || '').trim().toLowerCase();
  if (normalized === 'approved') return false;
  if (normalized === 'pending') {
    return Boolean(latestRequest?.changesRequested);
  }
  return ['not_submitted', 'rejected', 'on_hold', ''].includes(normalized);
}

export function buildVerificationReminderMessage(blockCode, status = 'not_submitted') {
  if (blockCode === 'GRADUATION_EXPIRED') {
    return 'Your confirmed graduation year has passed, so student internship features are no longer eligible. Contact support or request an admin review if your graduation year needs correction.';
  }
  if (blockCode === 'PENDING_ACTION_LIMIT_REACHED') {
    return 'You have reached the 5-action discovery limit while verification is pending. Complete or await admin verification approval to unlock unlimited actions, saving, and details.';
  }
  if (blockCode === 'LOGIN_REQUIRED') {
    return 'Please log in to view full internship details and interact with opportunities.';
  }
  if (status === 'on_hold') {
    return 'Your student verification request is currently on hold. Check your notifications or submit updated details in the Verification Centre.';
  }
  if (status === 'rejected') {
    return 'Your student verification request requires changes or resubmission before using this feature.';
  }
  if (status === 'pending') {
    return 'Approved student verification is required before saving internships, applying, or opening internship details.';
  }
  return 'Verify your student profile with your college ID to unlock internship details, saving, and unlimited discovery actions.';
}

export const STUDENT_ELIGIBILITY_USER_SELECT =
  'role name username headline email phone location profileIcon profilePhotoFaceVerified college course branch graduationYear graduationYearVerified experienceLevel bio skills primarySkills interests resumeUrl completionPercentage collegeIdVerified studentVerificationStatus pendingVerificationActionCount collegeIdDocument collegeIdDocumentFileId';

export function buildRestrictedFeatureMessage(eligibility, featureLabel) {
  if (eligibility?.graduationExpired) {
    return buildVerificationReminderMessage('GRADUATION_EXPIRED', eligibility.verificationStatus);
  }
  if (eligibility?.blockCode === 'PROFILE_INCOMPLETE' && eligibility?.blockMessage) {
    return eligibility.blockMessage;
  }
  return `Student profile verification is required to ${featureLabel}.`;
}

export function evaluateStudentEligibility(
  user,
  { pendingActionCount = 0, referenceDate = new Date(), latestRequest = null } = {}
) {
  if (!user) {
    return {
      authenticated: false,
      role: 'guest',
      verificationStatus: 'not_submitted',
      isVerified: false,
      graduationYear: null,
      graduationYearVerified: false,
      graduationExpired: false,
      pendingActionCount: 0,
      remainingPendingActions: 0,
      canBrowseListings: true,
      canOpenDetails: false,
      canSaveInternships: false,
      canViewSavedInternships: false,
      canUseChats: false,
      canApply: false,
      canSwipeDiscover: false,
      canUseRestrictedStudentFeatures: false,
      blockCode: 'LOGIN_REQUIRED',
      discoveryBlockCode: 'LOGIN_REQUIRED',
      blockMessage: buildVerificationReminderMessage('LOGIN_REQUIRED'),
    };
  }

  const role = String(user.role || '').trim().toLowerCase();
  if (role !== 'student') {
    return {
      authenticated: true,
      role,
      verificationStatus: 'approved',
      isVerified: true,
      graduationYear: parseGraduationYear(user.graduationYear),
      graduationYearVerified: true,
      graduationExpired: false,
      pendingActionCount: 0,
      remainingPendingActions: PENDING_DISCOVERY_ACTION_LIMIT,
      canBrowseListings: true,
      canOpenDetails: true,
      canSaveInternships: true,
      canViewSavedInternships: true,
      canUseChats: true,
      canApply: false,
      canSwipeDiscover: true,
      canUseRestrictedStudentFeatures: true,
      blockCode: null,
      discoveryBlockCode: null,
      blockMessage: '',
    };
  }

  const verificationStatus = normalizeStudentVerificationStatus(user, latestRequest);
  const graduationYear = parseGraduationYear(user.graduationYear);
  const graduationYearVerified = Boolean(
    user.graduationYearVerified || (verificationStatus === 'approved' && graduationYear !== null)
  );
  // All pass-out years (e.g. 2020, 2025) remain eligible once verified.
  const graduationExpired = false;

  const effectivePendingActions = Math.max(
    0,
    Number(user.pendingVerificationActionCount || 0),
    Number(pendingActionCount || 0)
  );
  const remainingPendingActions =
    verificationStatus === 'pending'
      ? Math.max(0, PENDING_DISCOVERY_ACTION_LIMIT - effectivePendingActions)
      : verificationStatus === 'approved' && !graduationExpired
      ? PENDING_DISCOVERY_ACTION_LIMIT
      : 0;

  if (graduationExpired) {
    const message = buildVerificationReminderMessage('GRADUATION_EXPIRED', verificationStatus);
    return {
      authenticated: true,
      role: 'student',
      verificationStatus,
      isVerified: false,
      graduationYear,
      graduationYearVerified,
      graduationExpired: true,
      pendingActionCount: effectivePendingActions,
      remainingPendingActions: 0,
      canBrowseListings: true,
      canOpenDetails: false,
      canSaveInternships: false,
      canViewSavedInternships: false,
      canUseChats: false,
      canApply: false,
      canSwipeDiscover: false,
      canUseRestrictedStudentFeatures: false,
      blockCode: 'GRADUATION_EXPIRED',
      discoveryBlockCode: 'GRADUATION_EXPIRED',
      blockMessage: message,
    };
  }

  if (verificationStatus === 'approved') {
    const plainUser = typeof user.toObject === 'function' ? user.toObject() : user;
    const hasProfileDetails = Boolean(
      'name' in plainUser ||
        'college' in plainUser ||
        'course' in plainUser ||
        'branch' in plainUser ||
        'skills' in plainUser ||
        'resumeUrl' in plainUser
    );
    const completionPercentage = hasProfileDetails
      ? calculateProfileCompletion(plainUser)
      : typeof plainUser.completionPercentage === 'number'
      ? plainUser.completionPercentage
      : 100;
    const missingProfileFields = hasProfileDetails
      ? getMissingStudentProfileFields(plainUser)
      : [];
    const profileComplete = completionPercentage >= 100 && missingProfileFields.length === 0;

    if (!profileComplete) {
      const preview = missingProfileFields.slice(0, 4).join(', ');
      const suffix = missingProfileFields.length > 4 ? ', and more' : '';
      const missingText = preview ? ` Missing: ${preview}${suffix}.` : '';
      return {
        authenticated: true,
        role: 'student',
        verificationStatus: 'approved',
        isVerified: true,
        graduationYear,
        graduationYearVerified,
        graduationExpired: false,
        pendingActionCount: effectivePendingActions,
        remainingPendingActions: PENDING_DISCOVERY_ACTION_LIMIT,
        canBrowseListings: true,
        canOpenDetails: false,
        canSaveInternships: false,
        canViewSavedInternships: false,
        canUseChats: false,
        canApply: false,
        canSwipeDiscover: true,
        canUseRestrictedStudentFeatures: false,
        blockCode: 'PROFILE_INCOMPLETE',
        discoveryBlockCode: 'PROFILE_INCOMPLETE',
        blockMessage: `Complete your student profile to 100% in Settings to unlock full internship details, applying, and chat (currently ${completionPercentage}%).${missingText}`,
      };
    }

    return {
      authenticated: true,
      role: 'student',
      verificationStatus: 'approved',
      isVerified: true,
      graduationYear,
      graduationYearVerified,
      graduationExpired: false,
      pendingActionCount: effectivePendingActions,
      remainingPendingActions: PENDING_DISCOVERY_ACTION_LIMIT,
      canBrowseListings: true,
      canOpenDetails: true,
      canSaveInternships: true,
      canViewSavedInternships: true,
      canUseChats: true,
      canApply: true,
      canSwipeDiscover: true,
      canUseRestrictedStudentFeatures: true,
      blockCode: null,
      discoveryBlockCode: null,
      blockMessage: '',
    };
  }

  if (verificationStatus === 'pending') {
    return {
      authenticated: true,
      role: 'student',
      verificationStatus: 'pending',
      isVerified: false,
      graduationYear,
      graduationYearVerified,
      graduationExpired: false,
      pendingActionCount: effectivePendingActions,
      remainingPendingActions,
      canBrowseListings: true,
      canOpenDetails: false,
      canSaveInternships: false,
      canViewSavedInternships: false,
      canUseChats: false,
      canApply: false,
      canSwipeDiscover: true,
      canUseRestrictedStudentFeatures: false,
      blockCode: 'VERIFICATION_REQUIRED',
      discoveryBlockCode: null,
      blockMessage: buildVerificationReminderMessage('VERIFICATION_REQUIRED', 'pending'),
    };
  }

  const blockMessage = buildVerificationReminderMessage('VERIFICATION_REQUIRED', verificationStatus);
  return {
    authenticated: true,
    role: 'student',
    verificationStatus,
    isVerified: false,
    graduationYear,
    graduationYearVerified,
    graduationExpired: false,
    pendingActionCount: effectivePendingActions,
    remainingPendingActions: 0,
    canBrowseListings: true,
    canOpenDetails: false,
    canSaveInternships: false,
    canViewSavedInternships: false,
    canUseChats: false,
    canApply: false,
    canSwipeDiscover: true,
    canUseRestrictedStudentFeatures: false,
    blockCode: 'VERIFICATION_REQUIRED',
    discoveryBlockCode: null,
    blockMessage,
  };
}

/**
 * Enforce both application submission prerequisites for students:
 * 1) approved student identity verification (and non-expired graduation year)
 * 2) 100% profile completion (skills/projects/certifications/achievements/URLs/open-to-work optional).
 */
export function evaluateStudentApplicationGate(
  user,
  { referenceDate = new Date(), latestRequest = null } = {}
) {
  const eligibility = evaluateStudentEligibility(user, { referenceDate, latestRequest });
  if (!user || eligibility.role !== 'student') {
    return {
      canApply: false,
      code: eligibility.blockCode || 'FORBIDDEN',
      message: eligibility.blockMessage || 'Only eligible student accounts can submit internship applications.',
      eligibility,
      requirements: {
        verificationApproved: false,
        verificationStatus: eligibility.verificationStatus,
        profileComplete: false,
        completionPercentage: 0,
        missingProfileFields: [],
      },
    };
  }

  const plainUser = typeof user.toObject === 'function' ? user.toObject() : user;
  const verificationApproved = Boolean(
    eligibility.isVerified &&
      eligibility.verificationStatus === 'approved' &&
      !eligibility.graduationExpired
  );
  const completionPercentage = calculateProfileCompletion(plainUser);
  const missingProfileFields = getMissingStudentProfileFields(plainUser);
  const profileComplete = completionPercentage >= 100 && missingProfileFields.length === 0;

  if (eligibility.graduationExpired) {
    return {
      canApply: false,
      code: 'GRADUATION_EXPIRED',
      message: eligibility.blockMessage,
      eligibility,
      requirements: {
        verificationApproved: false,
        verificationStatus: eligibility.verificationStatus,
        profileComplete,
        completionPercentage,
        missingProfileFields,
      },
    };
  }

  let canApply = true;
  let code = null;
  let message = '';

  if (!verificationApproved && !profileComplete) {
    canApply = false;
    code = 'VERIFICATION_REQUIRED';
    message = `Before submitting an application, your student identity verification must be approved and your profile completion must reach 100% (currently ${completionPercentage}%).`;
  } else if (!verificationApproved) {
    canApply = false;
    code = 'VERIFICATION_REQUIRED';
    message =
      eligibility.verificationStatus === 'pending'
        ? 'Your student identity verification must be approved before you can submit an application.'
        : eligibility.blockMessage;
  } else if (!profileComplete) {
    canApply = false;
    code = 'PROFILE_INCOMPLETE';
    const previewMissing = missingProfileFields.slice(0, 4).join(', ');
    const moreSuffix = missingProfileFields.length > 4 ? ', and more' : '';
    const missingDetail = previewMissing ? ` Missing: ${previewMissing}${moreSuffix}.` : '';
    message = `Complete your student profile to 100% in Settings before applying (currently ${completionPercentage}%).${missingDetail}`;
  }

  return {
    canApply,
    code,
    message,
    eligibility: {
      ...eligibility,
      canApply,
    },
    requirements: {
      verificationApproved,
      verificationStatus: eligibility.verificationStatus,
      profileComplete,
      completionPercentage,
      missingProfileFields,
    },
  };
}
