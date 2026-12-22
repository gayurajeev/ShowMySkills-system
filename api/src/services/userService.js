import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { generateOtp } from '../utils/otp.js';
import { emailService } from './emailService.js';
import bcrypt from 'bcryptjs';
import { authorize, digest, fail, generateTokenPair, refreshAccessToken, scoped } from './sessions.js';
import { changeAccount } from './roleService.js';
export { generateTokenPair };
import { User } from '../models/User.js';
import Internship from '../models/Internship.js';
import Application from '../models/Application.js';
import Bookmark from '../models/Bookmark.js';
import VerificationRequest from '../models/VerificationRequest.js';
import { OtpVerification } from '../models/OtpVerification.js';
import {
  validateRoleSettingsPayload,
  sanitizeUserForClient,
  isVerifiedGraduationYearLocked,
  isModifyingVerifiedGraduationYear,
} from '../utils/roleSettingsPolicy.js';
import { storageService } from './storageService.js';
import { validateUploadedFile } from './uploadService.js';
import { issueTwoFactorChallenge, verifyTwoFactorChallenge } from './twoFactorService.js';
import { sanitizeProfileUpdate } from '../utils/profileUpdateSanitizer.js';
import {
  calculateProfileCompletion,
  getMissingCompanyProfileFields,
} from '../utils/profileCompletion.js';
import {
  normalizeCompanyHandle,
  slugifyCompanyHandle,
} from '../utils/companyHandle.js';
import { ensureCollegeInDatabase } from './collegeService.js';
import { verifyGoogleIdentity } from './googleIdentity.js';

export { calculateProfileCompletion };

const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'),10);
const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_COOLDOWN_MS = 60 * 1000; // 60 seconds between resends
const MAX_OTP_ATTEMPTS = 5;
const MAX_RESENDS_WINDOW = 5;
const RESEND_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

const SAFE_USER_SELECT = '-password -emailVerificationOtp -emailVerificationOtpExpires -passwordResetOtp -passwordResetOtpExpires -refreshTokens';

// Use positive projections for profile reads so newly added account/security
// fields are never exposed by these APIs by default.
const AUTHENTICATED_PROFILE_FIELDS = [
  'name username email phone role roles accountType emailVerified accountStatus roleTag displayOrder headline bio dob location profileIcon profilePhotoFaceVerified',
  'college course branch graduationYear graduationYearVerified graduationYearVerifiedAt experienceLevel',
  'studentVerificationStatus pendingVerificationActionCount',
  'ambassadorStatus ambassadorCompanyName ambassadorCompanyEmail ambassadorCompanyEmailVerified',
  'skills primarySkills interests projects certifications achievements metrics reputationScore topPercentile',
  'completionPercentage resumeUrl resumeFileId portfolioUrl githubUrl linkedinUrl openToWorkMessage',
  'companyProfile collegeProfile notificationPreferences privacyPreferences createdAt updatedAt',
].join(' ');

const PUBLIC_PROFILE_FIELDS = [
  '_id name username phone role roleTag headline bio location profileIcon',
  'college course branch graduationYear experienceLevel skills primarySkills interests projects certifications',
  'achievements metrics reputationScore starCount topPercentile completionPercentage portfolioUrl',
  'githubUrl linkedinUrl openToWorkMessage createdAt updatedAt',
  'companyProfile.companyName companyProfile.logo companyProfile.tagline companyProfile.aboutCompany',
  'companyProfile.establishedYear companyProfile.industryType companyProfile.companySize',
  'companyProfile.website companyProfile.linkedin companyProfile.awards companyProfile.certifications companyProfile.isVerified',
  'collegeProfile.collegeName collegeProfile.aboutCollege collegeProfile.establishedYear',
  'collegeProfile.collegeType collegeProfile.pincode collegeProfile.departments collegeProfile.courses',
  'collegeProfile.numberOfStudents collegeProfile.numberOfDepartments collegeProfile.placementRate',
  'collegeProfile.studentsPlaced collegeProfile.companiesVisited collegeProfile.highestPackage',
  'collegeProfile.averagePackage collegeProfile.internshipParticipation collegeProfile.website collegeProfile.linkedin',
].join(' ');

export const DIRECTORY_PROFILE_FIELDS = [
  '_id name username role roleTag headline bio location profileIcon',
  'college course branch graduationYear experienceLevel skills primarySkills interests projects certifications',
  'achievements metrics reputationScore starCount topPercentile completionPercentage portfolioUrl githubUrl linkedinUrl',
  'openToWorkMessage createdAt updatedAt',
  'companyProfile.companyName companyProfile.tagline companyProfile.industryType companyProfile.companySize',
  'companyProfile.website companyProfile.logo collegeProfile.collegeName collegeProfile.collegeType',
  'collegeProfile.website collegeProfile.logo',
].join(' ');

const DIRECTORY_PROFILE_FIELD_NAMES = new Set(DIRECTORY_PROFILE_FIELDS.split(/\s+/));
const DIRECTORY_SKILL_FIELDS = new Set(['name', 'level', 'endorsedCount']);
const DIRECTORY_PROJECT_FIELDS = new Set(['id', 'title', 'description', 'tags', 'verified', 'repoUrl', 'liveUrl']);
const DIRECTORY_METRIC_FIELDS = new Set(['label', 'value', 'color']);
const DIRECTORY_CERTIFICATION_FIELDS = new Set(['name', 'issuingOrganization', 'validationDate', 'isVerified']);
const DIRECTORY_ACHIEVEMENT_FIELDS = new Set(['achievement', 'year']);
const sanitizeDirectoryItems = (items, allowedFields) => {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    .map((item) => Object.fromEntries(
      Object.entries(item).filter(([field]) => allowedFields.has(field))
    ));
};

export const sanitizeDirectoryUser = (user) => {
  const source = typeof user?.toObject === 'function' ? user.toObject() : user;
  if (!source || typeof source !== 'object') return source;

  const sanitized = Object.fromEntries(
    Object.entries(source).filter(([field]) => DIRECTORY_PROFILE_FIELD_NAMES.has(field))
  );
  for (const group of ['companyProfile', 'collegeProfile']) {
    if (!source[group] || typeof source[group] !== 'object') continue;
    const nestedFields = [...DIRECTORY_PROFILE_FIELD_NAMES]
      .filter((field) => field.startsWith(`${group}.`))
      .map((field) => field.slice(group.length + 1));
    sanitized[group] = Object.fromEntries(
      Object.entries(source[group]).filter(([field]) => nestedFields.includes(field))
    );
  }
  if ('skills' in source) {
    sanitized.skills = sanitizeDirectoryItems(source.skills, DIRECTORY_SKILL_FIELDS);
  }
  if ('projects' in source) {
    sanitized.projects = sanitizeDirectoryItems(source.projects, DIRECTORY_PROJECT_FIELDS);
  }
  if ('metrics' in source) {
    sanitized.metrics = sanitizeDirectoryItems(source.metrics, DIRECTORY_METRIC_FIELDS);
  }
  if ('certifications' in source) {
    sanitized.certifications = sanitizeDirectoryItems(source.certifications, DIRECTORY_CERTIFICATION_FIELDS);
  }
  if ('achievements' in source) {
    sanitized.achievements = sanitizeDirectoryItems(source.achievements, DIRECTORY_ACHIEVEMENT_FIELDS);
  }
  if (typeof source.starCount === 'number' && Number.isFinite(source.starCount)) {
    sanitized.starCount = source.starCount;
  }
  if (typeof source.starCount === 'number' && Number.isFinite(source.starCount)) {
    sanitized.starCount = source.starCount;
  }
  if (
    source.collegeIdVerified ||
    source.studentVerificationStatus === 'approved' ||
    source.isIdentityVerified
  ) {
    sanitized.isIdentityVerified = true;
  }
  return sanitized;
};

const PUBLIC_PROFILE_FIELD_NAMES = new Set(PUBLIC_PROFILE_FIELDS.split(/\s+/));
const PUBLIC_COMPANY_PROFILE_FIELDS = new Set([
  'companyName', 'logo', 'tagline', 'aboutCompany', 'establishedYear',
  'industryType', 'companySize', 'website', 'linkedin', 'awards', 'certifications', 'isVerified',
]);
const PUBLIC_COMPANY_AWARD_FIELDS = new Set(['name', 'receivedYear', 'category']);
const PUBLIC_COMPANY_CERTIFICATION_FIELDS = new Set(['name', 'issuingBody', 'validationDate']);
const PUBLIC_COLLEGE_PROFILE_FIELDS = new Set([
  'collegeName', 'aboutCollege', 'establishedYear', 'collegeType', 'departments', 'courses',
  'numberOfStudents', 'numberOfDepartments', 'placementRate', 'studentsPlaced',
  'companiesVisited', 'highestPackage', 'averagePackage', 'internshipParticipation',
  'website', 'linkedin',
]);

const sanitizeStringArray = (value) =>
  Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];

const sanitizePublicProfile = (profile) => {
  const source = typeof profile?.toObject === 'function' ? profile.toObject() : profile;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return source;

  const sanitized = Object.fromEntries(
    Object.entries(source).filter(([field]) => PUBLIC_PROFILE_FIELD_NAMES.has(field))
  );
  for (const [field, allowedFields] of [
    ['skills', DIRECTORY_SKILL_FIELDS],
    ['projects', DIRECTORY_PROJECT_FIELDS],
    ['metrics', DIRECTORY_METRIC_FIELDS],
    ['certifications', DIRECTORY_CERTIFICATION_FIELDS],
    ['achievements', DIRECTORY_ACHIEVEMENT_FIELDS],
  ]) {
    if (field in source) sanitized[field] = sanitizeDirectoryItems(source[field], allowedFields);
  }
  if ('primarySkills' in source) sanitized.primarySkills = sanitizeStringArray(source.primarySkills);

  if (source.companyProfile && typeof source.companyProfile === 'object' && !Array.isArray(source.companyProfile)) {
    const company = Object.fromEntries(
      Object.entries(source.companyProfile).filter(([field]) => PUBLIC_COMPANY_PROFILE_FIELDS.has(field))
    );
    if ('awards' in company) company.awards = sanitizeDirectoryItems(company.awards, PUBLIC_COMPANY_AWARD_FIELDS);
    if ('certifications' in company) {
      company.certifications = sanitizeDirectoryItems(company.certifications, PUBLIC_COMPANY_CERTIFICATION_FIELDS);
    }
    sanitized.companyProfile = company;
  }
  if (source.collegeProfile && typeof source.collegeProfile === 'object' && !Array.isArray(source.collegeProfile)) {
    sanitized.collegeProfile = Object.fromEntries(
      Object.entries(source.collegeProfile)
        .filter(([field]) => PUBLIC_COLLEGE_PROFILE_FIELDS.has(field))
        .map(([field, value]) => [
          field,
          ['departments', 'courses'].includes(field) ? sanitizeStringArray(value) : value,
        ])
    );
  }
  if (typeof source.starCount === 'number' && Number.isFinite(source.starCount)) {
    sanitized.starCount = source.starCount;
  }
  if (
    source.collegeIdVerified ||
    source.studentVerificationStatus === 'approved' ||
    source.isIdentityVerified
  ) {
    sanitized.isIdentityVerified = true;
  }
  return sanitized;
};

const mergeProfileUpdate = (currentProfile, updateData) => {
  const merged = { ...currentProfile };
  for (const [path, value] of Object.entries(updateData)) {
    const segments = path.split('.');
    let target = merged;
    for (const segment of segments.slice(0, -1)) {
      target[segment] = { ...(target[segment] || {}) };
      target = target[segment];
    }
    target[segments.at(-1)] = value;
  }
  return merged;
};

const preserveTrustedMetadataForUnchangedItems = (updateData, currentProfile) => {
  const preserve = (submittedItems, existingItems, identityFields, trustedFields) => {
    if (!Array.isArray(submittedItems) || !Array.isArray(existingItems)) return submittedItems;
    const normalizeIdentity = (field, value) => {
      if (value == null) return null;
      if (field === 'validationDate') {
        const date = new Date(value);
        if (!Number.isNaN(date.getTime())) return date.toISOString();
      }
      if (['year', 'receivedYear'].includes(field) && value !== '') return Number(value);
      return JSON.stringify(value);
    };
    return submittedItems.map((submitted) => {
      const existing = existingItems.find((candidate) => identityFields.every((field) =>
        normalizeIdentity(field, candidate?.[field]) === normalizeIdentity(field, submitted?.[field])
      ));
      if (!existing) return submitted;
      const result = { ...submitted };
      for (const field of trustedFields) {
        if (existing[field] !== undefined) result[field] = existing[field];
      }
      return result;
    });
  };

  for (const [field, identityFields, trustedFields] of [
    ['skills', ['name', 'level'], ['endorsedCount']],
    ['projects', ['id', 'title', 'description', 'tags', 'repoUrl', 'liveUrl'], ['verified']],
    ['certifications', ['name', 'issuingOrganization', 'validationDate'], ['isVerified', 'certificateFile']],
    ['achievements', ['achievement', 'year'], ['proofFile']],
  ]) {
    if (updateData[field] !== undefined) {
      updateData[field] = preserve(updateData[field], currentProfile[field], identityFields, trustedFields);
    }
  }

  for (const [field, identityFields] of [
    ['awards', ['name', 'receivedYear', 'category']],
    ['certifications', ['name', 'issuingBody', 'validationDate']],
  ]) {
    const updatePath = `companyProfile.${field}`;
    if (updateData[updatePath] !== undefined) {
      updateData[updatePath] = preserve(
        updateData[updatePath],
        currentProfile.companyProfile?.[field],
        identityFields,
        ['certificateFile']
      );
    }
  }
};

const synchronizeCompletion = async (user, persist = false) => {
  const profile = typeof user.toObject === 'function' ? user.toObject() : user;
  const completionPercentage = calculateProfileCompletion(profile);
  if (Number(user.completionPercentage) !== completionPercentage) {
    user.completionPercentage = completionPercentage;
    if (persist && typeof user.save === 'function') await user.save();
  }
  return user;
};

const hashOtp = (otp) => {
  return digest(String(otp).trim());
};

async function resolveActorContext(userId, options = {}) {
  const isFindByIdMocked = User.findById !== mongoose.Model.findById;
  let existingUser = null;

  if (mongoose.connection.readyState === 1 || isFindByIdMocked) {
    existingUser = await User.findById(userId);
    if (!existingUser) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }
  }

  const actorRole = options.actorRole === 'admin' && existingUser?.roles?.includes('admin')
    ? 'admin' : existingUser?.role || options.actorRole || null;
  return { existingUser, actorRole };
}

async function applyPasswordChangeIfRequested(userId, data, existingUser = null) {
  const currentPass = data.currentPassword ?? data.passwords?.current;
  const newPass = data.newPassword ?? data.passwords?.newPass;
  const confirmPass = data.confirmPassword ?? data.passwords?.confirmPass;

  if (!currentPass && !newPass && !confirmPass) {
    return;
  }

  if (!currentPass || !newPass) {
    const error = new Error('Current password and new password are required');
    error.statusCode = 400;
    throw error;
  }

  if (confirmPass !== undefined && confirmPass !== newPass) {
    const error = new Error('New password and confirmation do not match');
    error.statusCode = 400;
    throw error;
  }

  if (typeof newPass !== 'string' || typeof currentPass !== 'string' || newPass.length < 6 || Buffer.byteLength(newPass) > 72) {
    const error = new Error('New passwords require at least 6 characters and at most 72 bytes.');
    error.statusCode = 400;
    throw error;
  }

  const userDoc = existingUser || (await User.findById(userId));
  if (!userDoc) {
    const error = new Error('User not found');
    error.statusCode = 404;
    throw error;
  }

  const matches = await bcrypt.compare(currentPass, userDoc.password);
  if (!matches) {
    const error = new Error('Current password is incorrect');
    error.statusCode = 400;
    throw error;
  }

  const result = await User.updateOne({ _id: userId, password: userDoc.password },
    { $set: { password: await bcrypt.hash(newPass, 10), refreshTokens: [], passwordResetOtp: null,
      passwordResetOtpExpires: null }, $inc: { authVersion: 1 } });
  if (!result.modifiedCount) fail('SESSION_REVOKED','Please log in again.',401);
}

const RESERVED_USERNAMES = new Set([
  'login', 'signup', 'register', 'forgot-password', 'reset-password', 'verify-email',
  'student', 'company', 'ambassador', 'admin', 'college', 'guest',
  'people', 'internships', 'launchpad', 'applications', 'chats', 'settings', 'help',
  'about', 'plans', 'verification', 'api', 'offline', 'favicon.ico',
]);

const normalizeUsernameInput = (raw) =>
  String(raw || '').trim().replace(/^@+/, '').toLowerCase();

const slugifyUsernameBase = (name, email = '') => {
  const fromName = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 24);
  if (fromName.length >= 3 && !RESERVED_USERNAMES.has(fromName)) return fromName;
  const fromEmail = String(email || '').split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 24);
  if (fromEmail.length >= 3 && !RESERVED_USERNAMES.has(fromEmail)) return fromEmail;
  return 'innovator';
};

async function generateUniqueUsername({ name = '', email = '', excludeUserId = null } = {}) {
  const base = slugifyUsernameBase(name, email);
  if (typeof User.exists !== 'function') return base;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const suffix = attempt === 0 ? '' : `-${attempt + 1}`;
    const candidate = `${base.slice(0, 30 - suffix.length)}${suffix}`;
    if (RESERVED_USERNAMES.has(candidate)) continue;
    const query = excludeUserId ? { username: candidate, _id: { $ne: excludeUserId } } : { username: candidate };
    // eslint-disable-next-line no-await-in-loop
    const taken = await User.exists(query);
    if (!taken) return candidate;
  }
  return `${base.slice(0, 22)}-${crypto.randomBytes(3).toString('hex')}`;
}

async function ensureUserUsername(user) {
  if (!user || user.username) return user?.username || '';
  if (!user._id || typeof User.updateOne !== 'function') return '';
  try {
    const generated = await generateUniqueUsername({
      name: user.name,
      email: user.email,
      excludeUserId: user._id,
    });
    const res = await User.updateOne(
      { _id: user._id, $or: [{ username: { $exists: false } }, { username: '' }, { username: null }] },
      { $set: { username: generated } }
    );
    if (res?.modifiedCount || res?.matchedCount) {
      user.username = generated;
    }
    return user.username || generated;
  } catch {
    return user.username || '';
  }
}

async function ensureLegacyMultiRoleFields(user) {
  if (!user) return user;
  await ensureUserUsername(user);
  const hasRoles = Array.isArray(user.roles) && user.roles.length > 0;
  if (hasRoles && user.accountType && user.accountStatus && Number.isFinite(user.authVersion)) {
    return user;
  }

  const legacyRole = String(user.role || '').trim().toLowerCase();
  if (!['student', 'company', 'admin'].includes(legacyRole)) {
    return user;
  }

  const accountType = user.accountType || (legacyRole === 'company' ? 'company' : 'individual');
  let roles = hasRoles ? user.roles : [];
  if (!roles.length) {
    if (legacyRole === 'company') {
      roles = ['company'];
    } else if (legacyRole === 'admin') {
      roles = ['student', 'admin'];
    } else {
      roles = user.ambassadorStatus === 'approved' ? ['student', 'ambassador'] : ['student'];
    }
  }
  const accountStatus = user.accountStatus || 'active';
  const authVersion = Number.isFinite(user.authVersion) ? user.authVersion : 1;

  await User.updateOne(
    { _id: user._id },
    { $set: { accountType, roles, accountStatus, authVersion } }
  );

  user.accountType = accountType;
  user.roles = roles;
  user.accountStatus = accountStatus;
  user.authVersion = authVersion;
  return user;
}

export const userService = {
  authenticate: async (email, password, role = null, factor = {}) => {
    if (!email || !password) {
      const error = new Error('Email and password are required');
      error.statusCode = 400;
      throw error;
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    // Pre-check database readiness to avoid hanging on disconnected cluster
    if (mongoose.connection.readyState !== 1) {
      const error = new Error('Database service is temporarily unavailable');
      error.statusCode = 503;
      error.isDatabaseError = true;
      throw error;
    }

    let user;
    try {
      const query = User.findOne({ email: normalizedEmail });
      user = await (typeof query.select === 'function' ? query.select('+twoFactorConfirmedAt') : query);
    } catch (dbErr) {
      if (
        dbErr.name === 'MongoServerSelectionError' ||
        dbErr.name === 'MongoNetworkError' ||
        dbErr.name === 'MongoTimeoutError' ||
        dbErr.message?.includes('timed out') ||
        dbErr.message?.includes('ECONNREFUSED')
      ) {
        const error = new Error('Database service is temporarily unavailable');
        error.statusCode = 503;
        error.isDatabaseError = true;
        error.originalError = dbErr;
        throw error;
      }
      throw dbErr;
    }

    if (!user || typeof user.password !== 'string' || !user.password) {
      await bcrypt.compare(password, DUMMY_HASH);
      const error = new Error('Email or password is incorrect.');
      error.statusCode = 401;
      throw error;
    }

    const passwordMatches = await bcrypt.compare(password, user.password);
    if (!passwordMatches) {
      const error = new Error('Email or password is incorrect.');
      error.statusCode = 401;
      throw error;
    }

    await ensureLegacyMultiRoleFields(user);
    const activeRole = role ?? user.role;
    authorize(user, activeRole);
    return { ...scoped(user, activeRole), ...await generateTokenPair(user, activeRole, false) };
  },

  authenticateWithGoogle: async ({ idToken, role } = {}) => {
    const error = (message, statusCode) => Object.assign(new Error(message), { statusCode });
    if (!['student', 'company', 'ambassador', 'admin'].includes(role)) {
      throw error('Choose a valid portal for Google sign-in.', 403);
    }
    const targetAccountRole = role;
    const identity = await verifyGoogleIdentity(idToken);
    const email = identity?.email?.trim().toLowerCase();
    const subject = identity?.sub;
    if (!email || !subject || identity.email_verified !== true) {
      throw error('A verified Google account is required.', 401);
    }

    let user = await User.findOne({ googleSubject: subject }).select('+googleSubject +twoFactorConfirmedAt');
    if (!user) {
      const existing = await User.findOne({ email }).select('+googleSubject +twoFactorConfirmedAt');
      if (existing) {
        await ensureLegacyMultiRoleFields(existing);
        if (!existing.roles?.includes(targetAccountRole)) {
          throw error('Choose the account type you registered with.', 403);
        }
        if (existing.googleSubject || !existing.emailVerified ||
            (!email.endsWith('@gmail.com') && !identity.hd)) {
          throw error('Sign in with your ShowMySkills email and password for this account.', 403);
        }
        user = existing;
      }
    }
    if (user) {
      await ensureLegacyMultiRoleFields(user);
      authorize(user, targetAccountRole);
    }
    if (!user && ['ambassador', 'admin'].includes(role)) {
      throw error('Please create a Student account and get approved before logging in here.', 403);
    }
    const mfa = false;
    const googlePicture =
      typeof identity.picture === 'string' && identity.picture.trim().startsWith('https://')
        ? identity.picture.trim().slice(0, 1024)
        : '';

    if (user) {
      if (!user.googleSubject) {
        const linked = await User.updateOne(
          { _id: user._id, googleSubject: { $exists: false } }, { $set: { googleSubject: subject } }
        );
        if (!linked.matchedCount && !await User.exists({ _id: user._id, googleSubject: subject })) {
          throw error('This account is already linked to a different Google account.', 409);
        }
        user.googleSubject = subject;
      }
      if (!user.profileIcon && googlePicture) {
        user.profileIcon = googlePicture;
        user.profilePhotoFaceVerified = false;
        user.completionPercentage = calculateProfileCompletion(user.toObject());
        await User.updateOne(
          { _id: user._id },
          {
            $set: {
              profileIcon: user.profileIcon,
              profilePhotoFaceVerified: false,
              completionPercentage: user.completionPercentage,
            },
          }
        );
      }
    } else {
      const name = String(identity.name || '').trim().slice(0, 200) || email.split('@')[0];
      const username = await generateUniqueUsername({ name, email });
      const payload = {
        name, username, email, role, googleSubject: subject, emailVerified: true,
        password: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
        accountType: role === 'company' ? 'company' : 'individual', roles: [role],
      roleTag: role === 'student' ? 'Student' : null,
        ...(googlePicture ? { profileIcon: googlePicture, profilePhotoFaceVerified: false } : {}),
        ...(role === 'company' ? { companyProfile: { companyName: name } } : {}),
      };
      try {
        user = await User.create({ ...payload, completionPercentage: calculateProfileCompletion(payload) });
      } catch (err) {
        if (err.code === 11000) throw error('This account already exists. Try signing in again.', 409);
        throw err;
      }
    }

    return { ...scoped(user, role), ...await generateTokenPair(user, role, mfa) };
  },

  refreshAccessToken,
  revokeRefreshToken: async token => {
    if (typeof token !== 'string') return;
    const hash = digest(token);
    await User.updateOne({ 'refreshTokens.token': hash }, { $pull: { refreshTokens: { token: hash } } });
  },

  createUser: async (userData) => {
    const {
      name,
      email,
      phone,
      password,
      role = 'student',
      college = '',
      graduationYear = null,
      collegeId = '',
      collegeIdDocument = null,
      collegeIdFile = null,
      companyName = '',
      website = '',
      collegeName = '',
      verificationToken = null,
    } = userData;

    if (!['student', 'company'].includes(role) || userData.roles !== undefined || userData.accountType !== undefined) {
      throw Object.assign(new Error('This role cannot register directly.'), { statusCode: 403 });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    let isEmailPreVerified = false;
    if (verificationToken && typeof verificationToken !== 'string') fail('INVALID_OTP','Invalid code.',400);
    if (verificationToken) {
      const otpRecord = await OtpVerification.findOneAndUpdate({
        expiresAt: { $gt: new Date() },
        target: normalizedEmail,
        type: 'signup_email',
        verified: true,
        verificationToken:digest(verificationToken), used: false,
      }, { $set: { used: true } });
      if (!otpRecord) fail('INVALID_OTP', 'Verification expired. Request another code.', 400);
      isEmailPreVerified = true;
    }

    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      const error = new Error('Email is already registered');
      error.statusCode = 409;
      throw error;
    }

    let uploadedIdDoc = null;
    const newUserId = new mongoose.Types.ObjectId();
    if (collegeIdFile && collegeIdFile.buffer) {
      const fileCheck = validateUploadedFile(collegeIdFile, 'studentIdDocument', {
        requireExtension: true,
      });
      if (!fileCheck.valid) {
        const err = new Error(fileCheck.message);
        err.statusCode = fileCheck.statusCode || 400;
        throw err;
      }
      uploadedIdDoc = await storageService.uploadFile({
        buffer: collegeIdFile.buffer,
        originalName: collegeIdFile.originalname || `student-id-${Date.now()}`,
        mimeType: collegeIdFile.mimetype,
        userId: newUserId.toString(),
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const otp = generateOtp();
    const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const parsedGradYear = graduationYear ? Number(graduationYear) : null;
    const hasInitialIdProof = Boolean(uploadedIdDoc?.fileId || collegeIdDocument);

    const userPayload = {
      _id: newUserId,
      name: name || companyName || collegeName || 'New User',
      username: await generateUniqueUsername({ name: name || companyName || collegeName, email: normalizedEmail }),
      email: normalizedEmail,
      phone: phone || '',
      password: hashedPassword,
      role,
      accountType: role === 'company' ? 'company' : 'individual', roles: [role],
      roleTag: role === 'student' ? 'Student' : null,
      college: college || collegeName || '',
      graduationYear: parsedGradYear,
      collegeId,
      collegeIdDocument: uploadedIdDoc ? null : collegeIdDocument,
      collegeIdDocumentFileId: uploadedIdDoc?.fileId || null,
      studentVerificationStatus: role === 'student' && hasInitialIdProof ? 'pending' : 'not_submitted',
      emailVerified: isEmailPreVerified,
      emailVerificationOtp: isEmailPreVerified ? null : hashOtp(otp),
      emailVerificationOtpExpires: isEmailPreVerified ? null : otpExpiresAt,
    };

    if (role === 'company') {
      userPayload.companyProfile = {
        companyName: companyName || name,
        website: website || '',
      };
    }

    userPayload.completionPercentage = calculateProfileCompletion(userPayload);

    let user;
    try {
      user = await User.create(userPayload);
      if (userPayload.college) {
        await ensureCollegeInDatabase(userPayload.college);
      }
      if (role === 'student' && hasInitialIdProof) {
        await VerificationRequest.create({
          user: user._id,
          role: 'student',
          type: 'College ID Document',
          institution: user.college || '',
          department: user.branch || '',
          studentSuppliedGraduationYear: parsedGradYear,
          graduationYear: parsedGradYear,
          docName: uploadedIdDoc?.originalName || collegeIdFile?.originalname || 'College_ID_Document',
          docMimeType: uploadedIdDoc?.mimeType || collegeIdFile?.mimetype || '',
          docSizeBytes: uploadedIdDoc?.sizeBytes || collegeIdFile?.size || 0,
          docUrl: '',
          docFileId: uploadedIdDoc?.fileId || '',
          storageProvider: uploadedIdDoc?.fileId ? 'centralized' : 'legacy',
          notes: 'Submitted during student registration.',
          status: 'pending',
          auditHistory: [
            {
              action: 'submitted',
              actor: user._id,
              actorRole: 'student',
              previousStatus: 'not_submitted',
              nextStatus: 'pending',
              graduationYear: parsedGradYear,
              note: 'Submitted during student registration.',
              timestamp: new Date(),
            },
          ],
        });
      }
    } catch (err) {
      if (uploadedIdDoc?.fileId) {
        await storageService.compensateFailedDbUpdate({
          fileId: uploadedIdDoc.fileId,
          userId: newUserId.toString(),
          context: 'student_signup_id_upload',
        });
      }
      throw err;
    }

    if (!isEmailPreVerified) {
      try {
        const appUrl = (process.env.APP_URL || 'https://showmyskills.xyphx.com').replace(/\/$/, '');
        const rawVerificationToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = hashOtp(rawVerificationToken);
        await OtpVerification.findOneAndUpdate(
          { target: normalizedEmail, type: 'email_verification_link' },
          {
            otpHash: tokenHash,
            expiresAt: otpExpiresAt,
            attempts: 0,
            lastSentAt: new Date(),
            verified: false,
            used: false,
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        const verificationUrl = `${appUrl}/verify-email?token=${rawVerificationToken}&email=${encodeURIComponent(normalizedEmail)}`;
        await emailService.sendEmailVerificationLink({
          to: normalizedEmail,
          name: user.name,
          verificationUrl,
          otp,
          expiresInMinutes: 15,
        });
      } catch (e) {
        console.warn('Email dispatch failed, continuing:', e.message);
      }
    }

    const userResponse = sanitizeUserForClient(user);

    if (isEmailPreVerified) {
      const tokens = await generateTokenPair(user);
      return {
        ...userResponse,
        ...tokens,
        token: tokens.accessToken,
        user: userResponse,
      };
    }

    return { signInRequired: true };
  },

  sendSignupOtp: async (email) => {
    if (typeof email !== 'string' || !email.includes('@')) {
      const err = new Error('A valid email address is required');
      err.statusCode = 400;
      throw err;
    }

    const normalizedEmail = String(email).trim().toLowerCase();



    const existingOtp = await OtpVerification.findOne({
      target: normalizedEmail,
      type: 'signup_email',
    });

    const now = new Date();

    if (existingOtp) {
      const elapsedSinceLastSend = now.getTime() - existingOtp.lastSentAt.getTime();
      if (elapsedSinceLastSend < RATE_LIMIT_COOLDOWN_MS) {
        const remainingSec = Math.ceil(
          (RATE_LIMIT_COOLDOWN_MS - elapsedSinceLastSend) / 1000
        );
        const err = new Error(
          `Please wait ${remainingSec} seconds before requesting a new code.`
        );
        err.statusCode = 429;
        throw err;
      }

      const isWithinResendWindow =
        now.getTime() - existingOtp.updatedAt.getTime() < RESEND_WINDOW_MS;
      if (isWithinResendWindow && existingOtp.resendCount >= MAX_RESENDS_WINDOW) {
        const err = new Error(
          'Maximum resend attempts reached. Please try again after 15 minutes.'
        );
        err.statusCode = 429;
        throw err;
      }
    }

    const plainOtp = generateOtp();
    const otpHash = hashOtp(plainOtp);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS);

    await OtpVerification.findOneAndUpdate(
      { target: normalizedEmail, type: 'signup_email' },
      {
        otpHash,
        expiresAt,
        attempts: 0,
        resendCount: existingOtp ? existingOtp.resendCount + 1 : 1,
        lastSentAt: now,
        verified: false,
        verifiedAt: null,
        used: false,
        verificationToken: null,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    try {
      const appUrl = (process.env.APP_URL || 'https://showmyskills.xyphx.com').replace(/\/$/, '');
      await emailService.sendEmailVerificationLink({
        to: normalizedEmail,
        name: 'there',
        verificationUrl: `${appUrl}/signup?email=${encodeURIComponent(normalizedEmail)}`,
        otp: plainOtp,
        expiresInMinutes: 10,
      });
    } catch (e) {
      console.warn('[UserService] Email dispatch failed, continuing:', e.message);
    }

    return {
      success: true,
      message: 'Verification code sent to your email address.',
    };
  },

  verifySignupOtp: async (email, otp) => {
    if (!email || !otp) {
      const err = new Error('Email and verification code are required');
      err.statusCode = 400;
      throw err;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const cleanOtp = String(otp).trim();

    const verificationToken = crypto.randomBytes(32).toString('hex');
    const filter = { target: normalizedEmail, type: 'signup_email', verified: false, used: false,
      expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_OTP_ATTEMPTS } };
    const record = await OtpVerification.findOneAndUpdate({ ...filter, otpHash: hashOtp(cleanOtp) },
      { $set: { verified: true, verifiedAt: new Date(), verificationToken:digest(verificationToken) } });
    if (!record) {
      await OtpVerification.updateOne(filter, { $inc: { attempts: 1 } });
      fail('INVALID_OTP', 'Invalid or expired code. Request a new code.', 400);
    }
    return {
      success: true,
      message: 'Email verified successfully.',
      verificationToken,
    };
  },

  verifyEmailOtp: async (email, otp) => {
    const filter = { email: String(email).trim().toLowerCase(), emailVerified: false,
      emailVerificationOtpExpires: { $gt: new Date() }, verificationAttempts: { $lt: MAX_OTP_ATTEMPTS } };
    const user = await User.findOneAndUpdate({ ...filter, emailVerificationOtp: hashOtp(String(otp)) },
      { $set: { emailVerified: true, emailVerificationOtp: null, emailVerificationOtpExpires: null } }, { new: true });
    if (!user) {
      await User.updateOne(filter, { $inc: { verificationAttempts: 1 } });
      fail('INVALID_OTP','Invalid or expired code.',400);
    }
    if (user.twoFactorEnabled) return { signInRequired: true };
    return { ...scoped(user, user.role), ...await generateTokenPair(user) };
  },

  verifyEmailLink: async (email, token) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail || !token) {
      const error = new Error('Email and verification token are required');
      error.statusCode = 400;
      throw error;
    }

    const tokenHash = hashOtp(String(token).trim());
    const record = await OtpVerification.findOne({
      target: normalizedEmail,
      type: 'email_verification_link',
      used: false,
    });

    if (!record || record.otpHash !== tokenHash) {
      const error = new Error('Invalid or expired verification link');
      error.statusCode = 400;
      throw error;
    }

    if (record.expiresAt && record.expiresAt < new Date()) {
      const error = new Error('Verification link has expired. Please request a new one.');
      error.statusCode = 400;
      throw error;
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }

    user.emailVerified = true;
    user.emailVerificationOtp = null;
    user.emailVerificationOtpExpires = null;
    await user.save({ validateModifiedOnly: true });

    record.verified = true;
    record.verifiedAt = new Date();
    record.used = true;
    await record.save();

    return { success: true, message: 'Email verified successfully' };
  },

  sendPasswordResetOtp: async (email) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      const error = new Error('A valid email address is required');
      error.statusCode = 400;
      throw error;
    }

    const user = await User.findOne({ email: normalizedEmail });

    // Protect against email enumeration
    if (!user) {
      return {
        success: true,
        message: 'If an account exists for this email, password recovery instructions have been sent.',
      };
    }

    const otp = generateOtp();
    const rawResetToken = crypto.randomBytes(32).toString('hex');
    const resetExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

    user.resetAttempts = 0;
    user.passwordResetOtp = hashOtp(otp);
    user.passwordResetOtpExpires = resetExpiresAt;
    await user.save({ validateModifiedOnly: true });

    await OtpVerification.findOneAndUpdate(
      { target: normalizedEmail, type: 'password_reset' },
      {
        otpHash: hashOtp(rawResetToken),
        expiresAt: resetExpiresAt,
        attempts: 0,
        lastSentAt: new Date(),
        verified: false,
        used: false,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    const appUrl = (process.env.APP_URL || 'https://showmyskills.xyphx.com').replace(/\/$/, '');
    const resetUrl = `${appUrl}/forgot-password?token=${rawResetToken}&email=${encodeURIComponent(normalizedEmail)}`;

    try {
      await emailService.sendForgotPasswordLink({
        to: normalizedEmail,
        name: user.name,
        resetUrl,
        otp,
        expiresInMinutes: 15,
      });
    } catch (e) {
      console.warn('Password reset email dispatch warning:', e.message);
    }

    return {
      success: true,
      message: 'If an account exists for this email, password recovery instructions have been sent.',
    };
  },

  verifyPasswordResetOtp: async (email, otp) => {
    const user = await User.findOneAndUpdate({
      email: String(email).trim().toLowerCase(), passwordResetOtpExpires: { $gt: new Date() },
      resetAttempts: { $lt: MAX_OTP_ATTEMPTS },
    }, { $inc: { resetAttempts: 1 } });
    if (!user || user.passwordResetOtp !== hashOtp(String(otp))) fail('INVALID_OTP','Invalid or expired code.',400);
    return { success: true, message: 'OTP verified successfully.' };
  },

  resetPassword: async (email, otp, newPassword, token = null) => {
    const target = String(email).trim().toLowerCase();
    if (typeof newPassword !== 'string' || newPassword.length < 6 || Buffer.byteLength(newPassword) > 72)
      fail('INVALID_PASSWORD','Choose a valid password.',400);
    const filter = { email: target, passwordResetOtpExpires: { $gt: new Date() } };
    if (token) {
      const record = await OtpVerification.findOneAndUpdate({ target, type: 'password_reset', used: false,
        expiresAt: { $gt: new Date() }, otpHash: hashOtp(String(token).trim()) }, { $set: { used: true } });
      if (!record) fail('INVALID_TOKEN','Invalid or expired link.',400);
      filter.passwordResetOtpExpires = record.expiresAt;
    } else {
      await userService.verifyPasswordResetOtp(target, otp);
      filter.passwordResetOtp = hashOtp(String(otp));
    }
    const result = await User.updateOne(filter, { $set: { password: await bcrypt.hash(newPassword,10),
      passwordResetOtp: null, passwordResetOtpExpires: null, refreshTokens: [] }, $inc: { authVersion: 1 } });
    if (!result.modifiedCount) fail('INVALID_TOKEN','Invalid or expired reset.',400);
    return { success:true, message:'Password updated successfully. You can now log in.' };
  },

  requestAccountDeletionOtp: async (userId) => {
    const user = await User.findById(userId).select('name email');
    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }

    const normalizedEmail = String(user.email).trim().toLowerCase();
    const existingOtp = await OtpVerification.findOne({
      target: normalizedEmail,
      type: 'account_deletion',
    });

    const now = new Date();
    if (existingOtp && !existingOtp.used) {
      const elapsedSinceLastSend = now.getTime() - existingOtp.lastSentAt.getTime();
      if (elapsedSinceLastSend < RATE_LIMIT_COOLDOWN_MS) {
        const remainingSec = Math.ceil((RATE_LIMIT_COOLDOWN_MS - elapsedSinceLastSend) / 1000);
        const err = new Error(`Please wait ${remainingSec} seconds before requesting a new code.`);
        err.statusCode = 429;
        throw err;
      }

      const isWithinResendWindow =
        now.getTime() - existingOtp.updatedAt.getTime() < RESEND_WINDOW_MS;
      if (isWithinResendWindow && existingOtp.resendCount >= MAX_RESENDS_WINDOW) {
        const err = new Error('Maximum resend attempts reached. Please try again after 15 minutes.');
        err.statusCode = 429;
        throw err;
      }
    }

    const plainOtp = generateOtp();
    const otpHash = hashOtp(plainOtp);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS);

    await OtpVerification.findOneAndUpdate(
      { target: normalizedEmail, type: 'account_deletion' },
      {
        otpHash,
        expiresAt,
        attempts: 0,
        resendCount: existingOtp ? existingOtp.resendCount + 1 : 1,
        lastSentAt: now,
        verified: false,
        verifiedAt: null,
        used: false,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    await emailService.sendAccountDeletionOtp({
      to: normalizedEmail,
      name: user.name,
      otp: plainOtp,
      expiresInMinutes: 10,
    });

    return {
      success: true,
      message: 'Account deletion verification OTP sent to your registered email.',
    };
  },

  confirmAccountDeletion: async (userId, otp) => {
    const cleanOtp = String(otp || '').trim();
    if (!cleanOtp) {
      const err = new Error('Verification OTP is required to delete your account.');
      err.statusCode = 400;
      throw err;
    }

    const user = await User.findById(userId).select('email');
    if (!user) {
      const err = new Error('User not found');
      err.statusCode = 404;
      throw err;
    }

    const normalizedEmail = String(user.email).trim().toLowerCase();
    const record = await OtpVerification.findOne({
      target: normalizedEmail,
      type: 'account_deletion',
      used: false,
    });

    if (!record) {
      const err = new Error('No active account deletion request found. Please request a new OTP.');
      err.statusCode = 400;
      throw err;
    }

    if (record.expiresAt < new Date()) {
      const err = new Error('OTP code has expired. Please request a new one.');
      err.statusCode = 400;
      throw err;
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      const err = new Error('Maximum verification attempts reached. Please request a new OTP.');
      err.statusCode = 429;
      throw err;
    }

    if (hashOtp(cleanOtp) !== record.otpHash) {
      record.attempts += 1;
      await record.save();
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - record.attempts);
      const err = new Error(
        remaining > 0
          ? `Invalid OTP code. ${remaining} attempt(s) remaining.`
          : 'Maximum verification attempts reached. Please request a new OTP.'
      );
      err.statusCode = remaining > 0 ? 400 : 429;
      throw err;
    }

    record.verified = true;
    record.verifiedAt = new Date();
    record.used = true;
    await record.save();

    await changeAccount({ id: userId }, userId, 'delete', 'Account deletion verified by OTP');

    return {
      success: true,
      message: 'Your account has been permanently deleted.',
    };
  },

  getCurrentUserById: async (userId) => {
    const user = await User.findById(userId).select(AUTHENTICATED_PROFILE_FIELDS);
    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }
    await synchronizeCompletion(user, true);
    const safeUser = sanitizeUserForClient(user, { includeSessionCount: true });
    if (typeof safeUser.activeSessionCount !== 'number' && mongoose.connection.readyState === 1 && typeof User.aggregate === 'function') {
      try {
        const [sessionData] = await User.aggregate([
          { $match: { _id: new mongoose.Types.ObjectId(String(userId)) } },
          {
            $project: {
              activeSessionCount: {
                $size: {
                  $filter: {
                    input: { $ifNull: ['$refreshTokens', []] },
                    as: 'session',
                    cond: { $gt: ['$$session.expiresAt', new Date()] },
                  },
                },
              },
            },
          },
        ]);
        if (typeof sessionData?.activeSessionCount === 'number') safeUser.activeSessionCount = sessionData.activeSessionCount;
      } catch {
        // Session counts are informational; profile access should still succeed.
      }
    }
    return safeUser;
  },

  getUserById: async (userId) => {
    // Email and resume URL are loaded only to calculate the complete score; omit them from
    // the returned public profile object.
    const rawIdentifier = String(userId || '').trim();
    const selectFields = `${PUBLIC_PROFILE_FIELDS} email resumeUrl privacyPreferences studentVerificationStatus`;
    let user = null;
    if (!rawIdentifier.startsWith('@') && (mongoose.isValidObjectId(rawIdentifier) || mongoose.connection.readyState !== 1)) {
      user = await User.findById(rawIdentifier).select(selectFields);
    } else {
      const handle = normalizeUsernameInput(rawIdentifier);
      if (handle && typeof User.findOne === 'function') {
        user = await User.findOne({ username: handle }).select(selectFields);
      }
    }
    if (!user || user.privacyPreferences?.publicProfile === false) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }
    await ensureUserUsername(user);
    await synchronizeCompletion(user);
    const profile = sanitizePublicProfile(user);
    if (user.privacyPreferences?.showPhoneInPortfolio === false) {
      delete profile.phone;
    }
    if (user.privacyPreferences?.showResumeInPortfolio !== false && user.resumeUrl) {
      profile.resumeUrl = user.resumeUrl;
    }
    if (user.privacyPreferences?.showScoresToRecruiters === false) {
      delete profile.reputationScore;
      delete profile.topPercentile;
      delete profile.metrics;
    }
    return profile;
  },

  updateProfile: async (userId, data, options = {}) => {
    const { existingUser, actorRole } = await resolveActorContext(userId, options);
    validateRoleSettingsPayload(actorRole, data, existingUser);
    const safeData = sanitizeProfileUpdate(data);
    if (data.notificationPreferences !== undefined) {
      safeData.notificationPreferences = data.notificationPreferences;
    }
    const directFields = [
      'name',
      'username',
      'headline',
      'bio',
      'location',
      'phone',
      'dob',
      'profileIcon',
      'college',
      'course',
      'branch',
      'graduationYear',
      'experienceLevel',
      'skills',
      'primarySkills',
      'interests',
      'projects',
      'certifications',
      'achievements',
      'resumeUrl',
      'portfolioUrl',
      'githubUrl',
      'linkedinUrl',
      'companyProfile',
      'collegeProfile',
      'openToWorkMessage',
      'notificationPreferences',
      'privacyPreferences',
    ];

    const updateData = {};
    const fileIdsToDelete = new Set();
    for (const key of directFields) {
      if (safeData[key] !== undefined) {
        if (key === 'username') {
          const normalizedHandle = normalizeUsernameInput(safeData[key]);
          if (!/^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/.test(normalizedHandle) || RESERVED_USERNAMES.has(normalizedHandle)) {
            const err = new Error('Username must be 3-30 characters using lowercase letters, numbers, dots, underscores, or hyphens.');
            err.statusCode = 400;
            throw err;
          }
          if (typeof User.exists === 'function' && await User.exists({ username: normalizedHandle, _id: { $ne: existingUser._id } })) {
            const err = new Error('This username is already taken.');
            err.statusCode = 409;
            throw err;
          }
          updateData.username = normalizedHandle;
        } else {
          updateData[key] = typeof safeData[key] === 'string' && key === 'name' ? safeData[key].trim() : safeData[key];
        }
      }
    }

    if (data.profileIcon === '' || data.profileIcon === null) {
      updateData.profileIconFileId = null;
      if (existingUser?.profileIconFileId) {
        fileIdsToDelete.add(existingUser.profileIconFileId);
      }
    }

    if (data.notificationPreferences && typeof data.notificationPreferences === 'object') {
      for (const [prefKey, prefVal] of Object.entries(data.notificationPreferences)) {
        updateData[`notificationPreferences.${prefKey}`] = Boolean(prefVal);
      }
    }

    if (data.privacyPreferences && typeof data.privacyPreferences === 'object') {
      for (const [privKey, privVal] of Object.entries(data.privacyPreferences)) {
        updateData[`privacyPreferences.${privKey}`] = Boolean(privVal);
      }
    }

    // Flatten nested groups into dotted updates so omitted sibling values remain intact.
    for (const field of [
      'companyProfile',
      'collegeProfile',
      'notificationPreferences',
      'privacyPreferences',
    ]) {
      if (safeData[field] && typeof safeData[field] === 'object' && !Array.isArray(safeData[field])) {
        delete updateData[field];
        for (const [subKey, subVal] of Object.entries(safeData[field])) {
          updateData[`${field}.${subKey}`] = subVal;
        }
      }
    }

    if (data.logo !== undefined) {
      updateData['companyProfile.logo'] = data.logo;
      updateData.profileIcon = data.logo;
      if (data.logo === '' || data.logo === null) {
        updateData['companyProfile.logoFileId'] = null;
        updateData.profileIconFileId = null;
        if (existingUser?.companyProfile?.logoFileId) {
          fileIdsToDelete.add(existingUser.companyProfile.logoFileId);
        }
        if (existingUser?.profileIconFileId) {
          fileIdsToDelete.add(existingUser.profileIconFileId);
        }
      }
    } else if (data.companyProfile?.logo !== undefined) {
      updateData.profileIcon = data.companyProfile.logo;
      if (data.companyProfile.logo === '' || data.companyProfile.logo === null) {
        updateData['companyProfile.logoFileId'] = null;
        updateData.profileIconFileId = null;
        if (existingUser?.companyProfile?.logoFileId) {
          fileIdsToDelete.add(existingUser.companyProfile.logoFileId);
        }
        if (existingUser?.profileIconFileId) {
          fileIdsToDelete.add(existingUser.profileIconFileId);
        }
      }
    }

    if (data.logoFileId !== undefined) {
      updateData['companyProfile.logoFileId'] = data.logoFileId;
      updateData.profileIconFileId = data.logoFileId;
    }

    if (data.backgroundImage !== undefined) {
      updateData['companyProfile.backgroundImage'] = data.backgroundImage;
      if (data.backgroundImage === '' || data.backgroundImage === null) {
        updateData['companyProfile.backgroundImageFileId'] = null;
        if (existingUser?.companyProfile?.backgroundImageFileId) {
          fileIdsToDelete.add(existingUser.companyProfile.backgroundImageFileId);
        }
      }
    } else if (
      data.companyProfile?.backgroundImage === '' ||
      data.companyProfile?.backgroundImage === null
    ) {
      updateData['companyProfile.backgroundImageFileId'] = null;
      if (existingUser?.companyProfile?.backgroundImageFileId) {
        fileIdsToDelete.add(existingUser.companyProfile.backgroundImageFileId);
      }
    }

    if (data.backgroundImageFileId !== undefined) {
      updateData['companyProfile.backgroundImageFileId'] = data.backgroundImageFileId;
    }

    const yearVal = safeData.establishedYear !== undefined ? safeData.establishedYear : safeData.establishmentYear;
    if (yearVal !== undefined) {
      updateData['companyProfile.establishedYear'] = yearVal ? Number(yearVal) : null;
    }
    const sizeVal = safeData.companySize !== undefined ? safeData.companySize : safeData.teamSize;
    if (sizeVal !== undefined) {
      updateData['companyProfile.companySize'] = sizeVal ? String(sizeVal).trim() : '';
    }

    if (safeData.github !== undefined && updateData.githubUrl === undefined) updateData.githubUrl = safeData.github;
    if (safeData.linkedin !== undefined && updateData.linkedinUrl === undefined) updateData.linkedinUrl = safeData.linkedin;
    if (safeData.department !== undefined && updateData.branch === undefined) updateData.branch = safeData.department;
    if (safeData.about !== undefined && updateData.bio === undefined) updateData.bio = safeData.about;
    if (safeData.collegeName !== undefined && updateData.college === undefined) updateData.college = safeData.collegeName;
    if (safeData.gradYear !== undefined && safeData.gradYear !== '' && updateData.graduationYear === undefined) {
      updateData.graduationYear = Number(safeData.gradYear);
    }

    const currentProfile = await User.findById(userId).select(
      `${AUTHENTICATED_PROFILE_FIELDS} isVerified collegeIdVerified`
    );
    if (!currentProfile) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }
    const currentProfileData = typeof currentProfile.toObject === 'function'
      ? currentProfile.toObject()
      : currentProfile;

    // Keep flat company fields synchronized with nested companyProfile subfields.
    const isCompanyAccount = (actorRole || currentProfileData.role) === 'company';
    if (isCompanyAccount) {
      if (safeData.companyName !== undefined && updateData['companyProfile.companyName'] === undefined) {
        updateData['companyProfile.companyName'] = String(safeData.companyName || '').trim();
        if (updateData.name === undefined) {
          updateData.name = updateData['companyProfile.companyName'];
        }
      } else if (safeData.name !== undefined && updateData['companyProfile.companyName'] === undefined) {
        updateData['companyProfile.companyName'] = String(safeData.name || '').trim();
      }
      if (safeData.tagline !== undefined && updateData['companyProfile.tagline'] === undefined) {
        updateData['companyProfile.tagline'] = String(safeData.tagline || '').trim();
        if (updateData.headline === undefined) {
          updateData.headline = updateData['companyProfile.tagline'];
        }
      }
      const aboutCompanyVal =
        safeData.aboutCompany !== undefined ? safeData.aboutCompany : safeData.about;
      if (aboutCompanyVal !== undefined && updateData['companyProfile.aboutCompany'] === undefined) {
        updateData['companyProfile.aboutCompany'] = String(aboutCompanyVal || '').trim();
        if (updateData.bio === undefined) {
          updateData.bio = updateData['companyProfile.aboutCompany'];
        }
      }
      if (safeData.website !== undefined && updateData['companyProfile.website'] === undefined) {
        updateData['companyProfile.website'] = String(safeData.website || '').trim();
      }
      if (safeData.industryType !== undefined && updateData['companyProfile.industryType'] === undefined) {
        updateData['companyProfile.industryType'] = String(safeData.industryType || '').trim();
      }
      if (safeData.linkedin !== undefined && updateData['companyProfile.linkedin'] === undefined) {
        updateData['companyProfile.linkedin'] = String(safeData.linkedin || '').trim();
      }
    }
    if (
      currentProfileData.role === 'student' &&
      isModifyingVerifiedGraduationYear(safeData, currentProfileData)
    ) {
      const error = new Error(
        'Forbidden: verified graduation year cannot be modified after administrator confirmation'
      );
      error.statusCode = 403;
      throw error;
    }
    if (
      currentProfileData.role === 'student' &&
      isVerifiedGraduationYearLocked(currentProfileData)
    ) {
      delete updateData.graduationYear;
    }
    if (currentProfileData.role === 'college' && currentProfileData.isVerified) {
      const savedInstitution = String(
        currentProfileData.collegeProfile?.collegeName || currentProfileData.college || ''
      ).trim().toLocaleLowerCase();
      const submittedInstitutions = [
        safeData.collegeProfile?.collegeName,
        safeData.college,
        safeData.collegeName,
      ].filter((value) => value !== undefined);
      if (submittedInstitutions.some((value) =>
        String(value || '').trim().toLocaleLowerCase() !== savedInstitution
      )) {
        const error = new Error('Verified institution identity cannot be changed through profile settings.');
        error.statusCode = 403;
        throw error;
      }
    }

    await applyPasswordChangeIfRequested(userId, safeData, existingUser);

    preserveTrustedMetadataForUnchangedItems(updateData, currentProfileData);
    const resultingProfile = mergeProfileUpdate(currentProfileData, updateData);
    updateData.completionPercentage = calculateProfileCompletion(resultingProfile);

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: updateData },
      { new: true, runValidators: true }
    ).select(
      AUTHENTICATED_PROFILE_FIELDS
    );

    if (updateData.college) {
      await ensureCollegeInDatabase(updateData.college);
    }

    // Keep existing internship postings synchronized with updated company branding.
    if (isCompanyAccount && mongoose.connection?.readyState === 1 && typeof Internship.updateMany === 'function') {
      const internshipUpdates = {};
      if (updateData['companyProfile.logo'] !== undefined) {
        internshipUpdates.companyLogo = updateData['companyProfile.logo'] || '';
      }
      if (updateData['companyProfile.aboutCompany'] !== undefined) {
        internshipUpdates.about = updateData['companyProfile.aboutCompany'] || '';
      }
      if (updateData['companyProfile.companyName']) {
        internshipUpdates.company = updateData['companyProfile.companyName'];
      }
      if (Object.keys(internshipUpdates).length > 0) {
        await Internship.updateMany({ postedBy: userId }, { $set: internshipUpdates }).catch(() => {});
      }
    }

    if (fileIdsToDelete.size > 0 && storageService.isConfigured()) {
      for (const fileId of fileIdsToDelete) {
        if (!fileId || typeof fileId !== 'string' || !fileId.trim()) continue;
        await storageService.deleteSupersededFile({
          fileId: fileId.trim(),
          userId: String(userId),
          context: 'user_profile_media_clear',
        });
      }
    }

    return sanitizeUserForClient(updatedUser);
  },

  updateResume: async (userId, resumeUrl) => {
    const user = await User.findById(userId).select(AUTHENTICATED_PROFILE_FIELDS);
    if (!user) return null;

    const currentProfile = typeof user.toObject === 'function' ? user.toObject() : user;
    const completionPercentage = calculateProfileCompletion({ ...currentProfile, resumeUrl });
    return User.findByIdAndUpdate(
      userId,
      { $set: { resumeUrl, completionPercentage } },
      { new: true, runValidators: true }
    ).select(AUTHENTICATED_PROFILE_FIELDS);
  },

  revokeAllSessions: async (userId, { keepRefreshToken = null } = {}) => {
    const update = typeof keepRefreshToken === 'string'
      ? { $pull: { refreshTokens: { token: { $ne: digest(keepRefreshToken) } } } }
      : { $set: { refreshTokens: [] }, $inc: { authVersion: 1 } };
    const user = await User.findByIdAndUpdate(userId, update, { new: true });
    return { activeSessionCount: user.refreshTokens.length };
  },

  updateSettings: async (userId, data, options = {}) => {
    const { existingUser, actorRole } = await resolveActorContext(userId, options);
    validateRoleSettingsPayload(actorRole, data, existingUser);
    const updateData = {};
    if (data.notificationPreferences && typeof data.notificationPreferences === 'object') {
      for (const [key, value] of Object.entries(data.notificationPreferences)) updateData[`notificationPreferences.${key}`] = Boolean(value);
    }
    if (data.privacyPreferences && typeof data.privacyPreferences === 'object') {
      for (const [key, value] of Object.entries(data.privacyPreferences)) updateData[`privacyPreferences.${key}`] = Boolean(value);
    }
    await applyPasswordChangeIfRequested(userId, data, existingUser);

    const updatedUser = await User.findByIdAndUpdate(userId, { $set: updateData }, { new: true }).select(
      AUTHENTICATED_PROFILE_FIELDS
    );

    return sanitizeUserForClient(updatedUser);
  },

  searchUsers: async ({ search = '', role = 'student', roleTag, college, skill, page = 1, limit = 20 }) => {
    if (!['student','company'].includes(role) || [search, roleTag, college, skill].some(value =>
        value !== undefined && (typeof value !== 'string' || value.length > 160)))
      fail('INVALID_FILTER','Invalid search.',400);
    const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = { role, accountStatus:'active', 'privacyPreferences.publicProfile':{ $ne:false }, completionPercentage: { $gte: 100 } };

    if (roleTag && roleTag !== 'All') {
      filter.roleTag = roleTag;
    }

    if (college) {
      filter.college = new RegExp(literal(college), 'i');
    }

    if (skill) {
      filter['skills.name'] = new RegExp(literal(skill), 'i');
    }

    if (search) {
      const regex = new RegExp(literal(search), 'i');
      filter.$or = [
        { name: regex },
        { college: regex },
        { headline: regex },
        { 'skills.name': regex },
        { branch: regex },
      ];
    }

    const skip = (Math.max(1, page) - 1) * limit;

    const [users, total] = await Promise.all([
      User.find(filter)
        .select(`${DIRECTORY_PROFILE_FIELDS} studentVerificationStatus`)
        .sort({ starCount: -1, displayOrder: 1, createdAt: 1 })
        .skip(skip)
        .limit(Number(limit)),
      User.countDocuments(filter),
    ]);

    await Promise.all(users.map((u) => ensureUserUsername(u)));
    const userIds = users.map((u) => u._id);
    const starCounts = userIds.length
      ? await Bookmark.aggregate([
          { $match: { itemType: 'candidate', candidate: { $in: userIds } } },
          { $group: { _id: '$candidate', count: { $sum: 1 } } },
        ])
      : [];
    const starMap = new Map(starCounts.map((entry) => [String(entry._id), entry.count]));

    return {
      users: users
        .map((u) => ({
          ...sanitizeDirectoryUser(u),
          starCount: starMap.get(String(u._id)) ?? Number(u.starCount || 0),
        }))
        .sort((a, b) => Number(b.starCount || 0) - Number(a.starCount || 0)),
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  getCompanyProfileByHandle: async (rawHandle) => {
    const cleanHandle = normalizeCompanyHandle(rawHandle);
    if (!cleanHandle) {
      const error = new Error('Company profile not found');
      error.statusCode = 404;
      throw error;
    }

    const selectFields = [
      '_id name username email phone role headline bio location profileIcon',
      'companyProfile completionPercentage privacyPreferences createdAt updatedAt',
    ].join(' ');

    const escaped = cleanHandle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const namePattern = new RegExp(`^${escaped.replace(/[-_]+/g, '[\\s\\-_]*')}$`, 'i');
    const baseFilter = {
      role: 'company',
      accountStatus: { $ne: 'disabled' },
      'privacyPreferences.publicProfile': { $ne: false },
    };

    let company = null;
    if (mongoose.isValidObjectId(cleanHandle)) {
      company = await User.findOne({ ...baseFilter, _id: cleanHandle }).select(selectFields);
    }
    if (!company && typeof User.findOne === 'function') {
      company = await User.findOne({ ...baseFilter, username: cleanHandle }).select(selectFields);
    }
    if (!company && typeof User.findOne === 'function') {
      company = await User.findOne({
        ...baseFilter,
        $or: [
          { 'companyProfile.companyName': namePattern },
          { name: namePattern },
        ],
      }).select(selectFields);
    }

    if (!company) {
      const error = new Error('Company profile not found');
      error.statusCode = 404;
      throw error;
    }

    const doc = typeof company.toObject === 'function' ? company.toObject() : company;
    const cp = doc.companyProfile || {};
    const companyName = String(cp.companyName || doc.name || '').trim();
    const resolvedHandle = doc.username || slugifyCompanyHandle(companyName);
    const completionPercentage = calculateProfileCompletion({ ...doc, role: 'company' });
    const missingFields = getMissingCompanyProfileFields({ ...doc, role: 'company' });

    const now = new Date();
    let activeJobs = [];
    let hiredCount = 0;

    if (mongoose.connection?.readyState === 1 && typeof Internship.find === 'function') {
      const companyNameRegex = companyName
        ? new RegExp(`^${companyName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
        : null;
      const ownerMatch = companyNameRegex
        ? { $or: [{ postedBy: doc._id }, { company: companyNameRegex }] }
        : { postedBy: doc._id };

      activeJobs = await Internship.find({
        ...ownerMatch,
        status: 'active',
        $or: [
          { applicationDeadline: null },
          { applicationDeadline: { $exists: false } },
          { applicationDeadline: { $gte: now } },
        ],
      })
        .select('_id role company companyLogo location mode duration stipend stipendText compensationType payPeriod employmentType skills applicantsCount createdAt applicationDeadline isVerified')
        .sort({ isFeatured: -1, createdAt: -1 })
        .limit(30)
        .lean();

      const jobIds = activeJobs.map((j) => j._id);
      if (jobIds.length && typeof Application.countDocuments === 'function') {
        hiredCount = await Application.countDocuments({
          internship: { $in: jobIds },
          status: { $in: ['hired', 'accepted', 'selected'] },
        }).catch(() => 0);
      }
    }

    const showPhone = doc.privacyPreferences?.showPhoneNumber !== false;

    return {
      _id: doc._id,
      id: String(doc._id),
      username: resolvedHandle,
      handle: `@${resolvedHandle}`,
      name: companyName,
      companyName,
      tagline: cp.tagline || doc.headline || '',
      logo: cp.logo || doc.profileIcon || '',
      backgroundImage: cp.backgroundImage || '',
      about: cp.aboutCompany || doc.bio || '',
      aboutCompany: cp.aboutCompany || doc.bio || '',
      location: doc.location || '',
      website: cp.website || '',
      linkedin: cp.linkedin || '',
      email: doc.email || '',
      phone: showPhone ? (doc.phone || '') : '',
      establishedYear: cp.establishedYear || null,
      companySize: cp.companySize || '',
      industryType: cp.industryType || '',
      isVerified: Boolean(cp.isVerified),
      completionPercentage,
      missingFields,
      awards: Array.isArray(cp.awards)
        ? cp.awards.map(({ name, receivedYear, category }) => ({ name, receivedYear, category }))
        : [],
      certifications: Array.isArray(cp.certifications)
        ? cp.certifications.map(({ name, issuingBody, validationDate }) => ({
            name,
            issuingBody,
            validationDate,
          }))
        : [],
      stats: {
        activePostings: activeJobs.length,
        internsHired: hiredCount,
        ppoConversion: 0,
        rating: '5.0 / 5.0',
      },
      activeJobs: activeJobs.map((job) => ({
        _id: job._id,
        id: String(job._id),
        role: job.role,
        company: job.company,
        companyLogo: job.companyLogo || cp.logo || doc.profileIcon || '',
        location: job.location || '',
        mode: job.mode || 'remote',
        duration: job.duration || '',
        stipend: job.stipendText || job.stipend || '',
        stipendText: job.stipendText || job.stipend || '',
        compensationType: job.compensationType || 'unpaid',
        payPeriod: job.payPeriod || null,
        employmentType: job.employmentType || 'Internship',
        skills: Array.isArray(job.skills) ? job.skills : [],
        applicantsCount: Number(job.applicantsCount || 0),
        createdAt: job.createdAt,
        applicationDeadline: job.applicationDeadline || null,
        isVerified: Boolean(job.isVerified || cp.isVerified),
      })),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  },

};
