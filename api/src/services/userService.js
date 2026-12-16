import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { generateOtp } from '../utils/otp.js';
import { emailService } from './emailService.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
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
import { calculateProfileCompletion } from '../utils/profileCompletion.js';
import { verifyGoogleIdentity } from './googleIdentity.js';

export { calculateProfileCompletion };

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_COOLDOWN_MS = 60 * 1000; // 60 seconds between resends
const MAX_OTP_ATTEMPTS = 5;
const MAX_RESENDS_WINDOW = 5;
const RESEND_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

const SAFE_USER_SELECT = '-password -emailVerificationOtp -emailVerificationOtpExpires -passwordResetOtp -passwordResetOtpExpires -refreshTokens';

// Use positive projections for profile reads so newly added account/security
// fields are never exposed by these APIs by default.
const AUTHENTICATED_PROFILE_FIELDS = [
  'name email phone role roleTag displayOrder headline bio dob location profileIcon',
  'college course branch graduationYear graduationYearVerified graduationYearVerifiedAt experienceLevel',
  'studentVerificationStatus pendingVerificationActionCount',
  'ambassadorStatus ambassadorCompanyName ambassadorCompanyEmail ambassadorCompanyEmailVerified',
  'skills primarySkills interests projects certifications achievements metrics reputationScore topPercentile',
  'completionPercentage resumeUrl resumeFileId portfolioUrl githubUrl linkedinUrl openToWorkMessage',
  'companyProfile collegeProfile notificationPreferences privacyPreferences createdAt updatedAt',
].join(' ');

const PUBLIC_PROFILE_FIELDS = [
  '_id name role roleTag headline bio location profileIcon',
  'college course branch graduationYear experienceLevel skills primarySkills interests projects certifications',
  'achievements metrics reputationScore topPercentile completionPercentage portfolioUrl',
  'githubUrl linkedinUrl openToWorkMessage createdAt updatedAt',
  'companyProfile.companyName companyProfile.logo companyProfile.tagline companyProfile.aboutCompany',
  'companyProfile.establishedYear companyProfile.industryType companyProfile.companySize',
  'companyProfile.website companyProfile.linkedin companyProfile.awards companyProfile.certifications',
  'collegeProfile.collegeName collegeProfile.aboutCollege collegeProfile.establishedYear',
  'collegeProfile.collegeType collegeProfile.pincode collegeProfile.departments collegeProfile.courses',
  'collegeProfile.numberOfStudents collegeProfile.numberOfDepartments collegeProfile.placementRate',
  'collegeProfile.studentsPlaced collegeProfile.companiesVisited collegeProfile.highestPackage',
  'collegeProfile.averagePackage collegeProfile.internshipParticipation collegeProfile.website collegeProfile.linkedin',
].join(' ');

export const DIRECTORY_PROFILE_FIELDS = [
  '_id name role roleTag headline bio location profileIcon',
  'college course branch graduationYear experienceLevel skills primarySkills interests projects certifications',
  'achievements metrics reputationScore topPercentile completionPercentage portfolioUrl githubUrl linkedinUrl',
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
  return sanitized;
};

const PUBLIC_PROFILE_FIELD_NAMES = new Set(PUBLIC_PROFILE_FIELDS.split(/\s+/));
const PUBLIC_COMPANY_PROFILE_FIELDS = new Set([
  'companyName', 'logo', 'tagline', 'aboutCompany', 'establishedYear',
  'industryType', 'companySize', 'website', 'linkedin', 'awards', 'certifications',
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
  return crypto.createHash('sha256').update(String(otp).trim()).digest('hex');
};

const getJwtSecrets = () => {
  const configured = process.env.JWT_SECRET;
  const placeholders = new Set([
    'dev_secret_key_showmyskills_2026',
    'replace-this-with-a-long-random-secret-before-deployment',
  ]);
  if (process.env.NODE_ENV === 'production') {
    if (!configured || configured.length < 32 || placeholders.has(configured)) {
      throw new Error('CRITICAL: JWT_SECRET must be set to a strong (>=32 chars) secret in production.');
    }
  }
  const jwtSecret = configured || 'dev_secret_key_showmyskills_2026';
  const refreshSecret =
    process.env.JWT_REFRESH_SECRET || `${jwtSecret}_refresh_showmyskills_secret`;
  return { jwtSecret, refreshSecret };
};

export const generateTokenPair = async (user) => {
  if (process.env.SINGLE_ADMIN_MODE === 'true' && user.role === 'admin' &&
      user.email !== process.env.OFFICIAL_ADMIN_EMAIL) {
    throw Object.assign(new Error('This administrator is disabled.'), { statusCode: 403 });
  }
  const { jwtSecret, refreshSecret } = getJwtSecrets();

  const accessToken = jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      roleTag: user.roleTag,
    },
    jwtSecret,
    { expiresIn: '15m', algorithm: 'HS256' }
  );

  const refreshToken = jwt.sign(
    {
      sub: user._id.toString(),
      type: 'refresh',
      jti: Math.random().toString(36).substring(2) + Date.now().toString(36),
    },
    refreshSecret,
    { expiresIn: '7d', algorithm: 'HS256' }
  );

  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const now = new Date();

  // Retain only valid tokens and append new refresh token (max 10 sessions)
  const validTokens = (user.refreshTokens || []).filter((t) => t.expiresAt > now);
  validTokens.push({ token: refreshToken, expiresAt, createdAt: now });
  user.refreshTokens = validTokens.slice(-10);

  await user.save({ validateModifiedOnly: true });

  return {
    accessToken,
    refreshToken,
    token: accessToken, // backward compatibility
  };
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

  const actorRole = existingUser?.role || options.actorRole || null;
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

  if (String(newPass).length < 6) {
    const error = new Error('New password must be at least 6 characters');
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

  userDoc.password = await bcrypt.hash(newPass, 10);
  await userDoc.save({ validateModifiedOnly: true });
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

    let loginAs = null;
    if (role) {
      const expectedRole = String(role).trim().toLowerCase();
      const actualRole = String(user.role || '').trim().toLowerCase();
      if (expectedRole === 'ambassador') {
        if (actualRole !== 'student') {
          const error = new Error(
            'Only verified student accounts can log in as Campus Ambassador.'
          );
          error.statusCode = 403;
          error.code = 'ROLE_MISMATCH';
          throw error;
        }
        const isApprovedAmbassador =
          user.ambassadorStatus === 'approved' || user.roleTag === 'Ambassador';
        if (!isApprovedAmbassador) {
          const message =
            user.ambassadorStatus === 'pending'
              ? 'Your Campus Ambassador request is pending admin verification.'
              : 'Your account is not verified as a Campus Ambassador yet. Request Campus Ambassador access first.';
          const error = new Error(message);
          error.statusCode = 403;
          error.code = 'AMBASSADOR_NOT_VERIFIED';
          throw error;
        }
        loginAs = 'ambassador';
      } else if (actualRole !== expectedRole) {
        const article = expectedRole === 'admin' ? 'an' : 'a';
        const roleLabel = expectedRole.charAt(0).toUpperCase() + expectedRole.slice(1);
        const error = new Error(
          `This account is not registered as ${article} ${roleLabel} account. Choose the correct account type.`
        );
        error.statusCode = 403;
        error.code = 'ROLE_MISMATCH';
        throw error;
      }
    }

    if (user.twoFactorEnabled && user.twoFactorConfirmedAt) {
      if (!factor.challengeId) {
        return { requiresTwoFactor: true, ...await issueTwoFactorChallenge(user, 'login') };
      }
      await verifyTwoFactorChallenge(user, 'login', factor.challengeId, factor.code);
    }

    const tokens = await generateTokenPair(user);

    const userObj = sanitizeUserForClient(user);
    delete userObj.twoFactorConfirmedAt;

    return {
      id: user._id.toString(),
      ...userObj,
      ...(loginAs ? { loginAs } : {}),
      ...tokens,
    };
  },

  authenticateWithGoogle: async ({ idToken, role, challengeId, code } = {}) => {
    const error = (message, statusCode) => Object.assign(new Error(message), { statusCode });
    if (!['student', 'company', 'ambassador'].includes(role)) {
      throw error('Choose Student, Company, or Ambassador for Google sign-in.', 403);
    }
    const targetAccountRole = role === 'ambassador' ? 'student' : role;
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
        if (!['student', 'company'].includes(existing.role) || existing.role !== targetAccountRole) {
          throw error('Choose the account type you registered with.', 403);
        }
        if (existing.googleSubject || !existing.emailVerified ||
            (!email.endsWith('@gmail.com') && !identity.hd)) {
          throw error('Sign in with your ShowMySkills email and password for this account.', 403);
        }
        user = existing;
      }
    }
    if (user && user.role !== targetAccountRole) {
      throw error('Choose the account type you registered with.', 403);
    }
    if (role === 'ambassador') {
      if (!user) {
        throw error('You must have a verified student account and admin approval before logging in as Campus Ambassador.', 403);
      }
      const isApprovedAmbassador =
        user.ambassadorStatus === 'approved' || user.roleTag === 'Ambassador';
      if (!isApprovedAmbassador) {
        throw error(
          user.ambassadorStatus === 'pending'
            ? 'Your Campus Ambassador request is pending admin verification.'
            : 'Your account is not verified as a Campus Ambassador yet. Request Campus Ambassador access first.',
          403
        );
      }
    }
    if (user?.twoFactorEnabled && user.twoFactorConfirmedAt) {
      if (!challengeId) {
        return { requiresTwoFactor: true, ...await issueTwoFactorChallenge(user, 'login') };
      }
      await verifyTwoFactorChallenge(user, 'login', challengeId, code);
    }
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
        user.completionPercentage = calculateProfileCompletion(user.toObject());
        await User.updateOne(
          { _id: user._id },
          { $set: { profileIcon: user.profileIcon, completionPercentage: user.completionPercentage } }
        );
      }
    } else {
      const name = String(identity.name || '').trim().slice(0, 200) || email.split('@')[0];
      const payload = {
        name, email, role, googleSubject: subject, emailVerified: true,
        password: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
        roleTag: role === 'student' ? 'Student' : null,
        ...(googlePicture ? { profileIcon: googlePicture } : {}),
        ...(role === 'company' ? { companyProfile: { companyName: name } } : {}),
      };
      try {
        user = await User.create({ ...payload, completionPercentage: calculateProfileCompletion(payload) });
      } catch (err) {
        if (err.code === 11000) throw error('This account already exists. Try signing in again.', 409);
        throw err;
      }
    }

    const tokens = await generateTokenPair(user);
    const safeUser = sanitizeUserForClient(user);
    delete safeUser.googleSubject;
    delete safeUser.twoFactorConfirmedAt;
    return {
      ...safeUser,
      id: String(user._id),
      ...(role === 'ambassador' ? { loginAs: 'ambassador' } : {}),
      ...tokens,
    };
  },

  refreshAccessToken: async (refreshToken) => {
    if (!refreshToken) {
      const error = new Error('Refresh token is required');
      error.statusCode = 400;
      throw error;
    }

    const { refreshSecret } = getJwtSecrets();

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, refreshSecret);
    } catch (err) {
      const error = new Error('Invalid or expired refresh token');
      error.statusCode = 401;
      error.code = 'REFRESH_TOKEN_EXPIRED';
      throw error;
    }

    const user = await User.findById(decoded.sub);
    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }

    const tokenRecordIndex = (user.refreshTokens || []).findIndex(
      (t) => t.token === refreshToken && t.expiresAt > new Date()
    );

    if (tokenRecordIndex === -1) {
      const error = new Error('Refresh token has been revoked or expired');
      error.statusCode = 401;
      error.code = 'REFRESH_TOKEN_REVOKED';
      throw error;
    }

    // Remove consumed refresh token for rotation
    user.refreshTokens.splice(tokenRecordIndex, 1);

    const tokens = await generateTokenPair(user);

    const userObj = user.toObject();
    delete userObj.password;
    delete userObj.refreshTokens;
    delete userObj.emailVerificationOtp;
    delete userObj.emailVerificationOtpExpires;
    delete userObj.passwordResetOtp;
    delete userObj.passwordResetOtpExpires;

    return {
      ...tokens,
      user: {
        id: user._id.toString(),
        ...userObj,
      },
    };
  },

  revokeRefreshToken: async (refreshToken) => {
    if (!refreshToken) return;
    const { refreshSecret } = getJwtSecrets();

    try {
      const decoded = jwt.verify(refreshToken, refreshSecret);
      await User.findByIdAndUpdate(decoded.sub, {
        $pull: { refreshTokens: { token: refreshToken } },
      });
    } catch {
      await User.updateMany(
        { 'refreshTokens.token': refreshToken },
        { $pull: { refreshTokens: { token: refreshToken } } }
      );
    }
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

    if (!['student', 'company', 'college'].includes(role)) {
      throw Object.assign(new Error('This role cannot register directly.'), { statusCode: 403 });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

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

    let isEmailPreVerified = false;
    if (verificationToken) {
      const otpRecord = await OtpVerification.findOne({
        target: normalizedEmail,
        type: 'signup_email',
        verified: true,
        verificationToken,
        used: false,
      });
      if (otpRecord) {
        isEmailPreVerified = true;
        otpRecord.used = true;
        await otpRecord.save();
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const otp = generateOtp();
    const otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const parsedGradYear = graduationYear ? Number(graduationYear) : null;
    const hasInitialIdProof = Boolean(uploadedIdDoc?.fileId || collegeIdDocument);

    const userPayload = {
      _id: newUserId,
      name: name || companyName || collegeName || 'New User',
      email: normalizedEmail,
      phone: phone || '',
      password: hashedPassword,
      role,
      roleTag: role === 'student' ? 'Student' : null,
      college: college || collegeName || '',
      graduationYear: parsedGradYear,
      collegeId,
      collegeIdDocument: uploadedIdDoc ? null : collegeIdDocument,
      collegeIdDocumentFileId: uploadedIdDoc?.fileId || null,
      studentVerificationStatus: role === 'student' && hasInitialIdProof ? 'pending' : 'not_submitted',
      emailVerified: isEmailPreVerified,
      emailVerificationOtp: isEmailPreVerified ? null : otp,
      emailVerificationOtpExpires: isEmailPreVerified ? null : otpExpiresAt,
    };

    if (role === 'company') {
      userPayload.companyProfile = {
        companyName: companyName || name,
        website: website || '',
      };
    } else if (role === 'college') {
      userPayload.collegeProfile = {
        collegeName: collegeName || name,
        website: website || '',
      };
    }

    userPayload.completionPercentage = calculateProfileCompletion(userPayload);

    let user;
    try {
      user = await User.create(userPayload);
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

    return userResponse;
  },

  sendSignupOtp: async (email) => {
    if (!email || !email.includes('@')) {
      const err = new Error('A valid email address is required');
      err.statusCode = 400;
      throw err;
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      const err = new Error('Email is already registered. Please log in.');
      err.statusCode = 409;
      throw err;
    }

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

    const record = await OtpVerification.findOne({
      target: normalizedEmail,
      type: 'signup_email',
    });

    if (!record) {
      const err = new Error('No OTP found. Please request a new verification code.');
      err.statusCode = 400;
      throw err;
    }

    const now = new Date();

    if (record.expiresAt < now) {
      const err = new Error('Verification code has expired. Please request a new code.');
      err.statusCode = 400;
      throw err;
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      const err = new Error('Too many failed attempts. Code invalidated. Please request a new code.');
      err.statusCode = 400;
      throw err;
    }

    const inputHash = hashOtp(cleanOtp);
    if (inputHash !== record.otpHash) {
      record.attempts += 1;
      await record.save();
      const remainingAttempts = Math.max(0, MAX_OTP_ATTEMPTS - record.attempts);
      const err = new Error(
        remainingAttempts > 0
          ? `Invalid verification code. ${remainingAttempts} attempts remaining.`
          : 'Invalid verification code. Maximum attempts reached. Please request a new code.'
      );
      err.statusCode = 400;
      throw err;
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    record.verified = true;
    record.verifiedAt = now;
    record.verificationToken = verificationToken;
    await record.save();

    return {
      success: true,
      message: 'Email verified successfully.',
      verificationToken,
    };
  },

  verifyEmailOtp: async (email, otp) => {
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select('+twoFactorConfirmedAt');

    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }

    if (!user.emailVerificationOtp) {
      const error = new Error('No OTP found. Please request a new OTP.');
      error.statusCode = 400;
      throw error;
    }

    if (user.emailVerificationOtp !== String(otp)) {
      const error = new Error('Invalid OTP');
      error.statusCode = 400;
      throw error;
    }

    if (!user.emailVerificationOtpExpires || user.emailVerificationOtpExpires < new Date()) {
      const error = new Error('OTP has expired');
      error.statusCode = 400;
      throw error;
    }

    user.emailVerified = true;
    user.emailVerificationOtp = null;
    user.emailVerificationOtpExpires = null;

    if (user.twoFactorEnabled && user.twoFactorConfirmedAt) {
      await user.save({ validateModifiedOnly: true });
      return { signInRequired: true };
    }
    const tokens = await generateTokenPair(user);

    const userResponse = user.toObject();
    delete userResponse.password;
    delete userResponse.refreshTokens;
    delete userResponse.emailVerificationOtp;
    delete userResponse.emailVerificationOtpExpires;

    return {
      ...userResponse,
      ...tokens,
    };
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

    user.passwordResetOtp = otp;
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
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }

    if (!user.passwordResetOtp || user.passwordResetOtp !== String(otp)) {
      const error = new Error('Invalid or expired OTP code');
      error.statusCode = 400;
      throw error;
    }

    if (user.passwordResetOtpExpires && user.passwordResetOtpExpires < new Date()) {
      const error = new Error('OTP code has expired. Please request a new one.');
      error.statusCode = 400;
      throw error;
    }

    return { success: true, message: 'OTP verified successfully.' };
  },

  resetPassword: async (email, otp, newPassword, token = null) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }

    if (!newPassword || String(newPassword).length < 6) {
      const error = new Error('New password must be at least 6 characters long');
      error.statusCode = 400;
      throw error;
    }

    if (token) {
      const tokenHash = hashOtp(String(token).trim());
      const tokenRecord = await OtpVerification.findOne({
        target: normalizedEmail,
        type: 'password_reset',
        used: false,
      });
      if (!tokenRecord || tokenRecord.otpHash !== tokenHash) {
        const error = new Error('Invalid or expired reset link');
        error.statusCode = 400;
        throw error;
      }
      if (tokenRecord.expiresAt && tokenRecord.expiresAt < new Date()) {
        const error = new Error('Reset link has expired. Please request a new one.');
        error.statusCode = 400;
        throw error;
      }
      tokenRecord.used = true;
      tokenRecord.verified = true;
      tokenRecord.verifiedAt = new Date();
      await tokenRecord.save();
    } else {
      if (!user.passwordResetOtp || user.passwordResetOtp !== String(otp)) {
        const error = new Error('Invalid or expired OTP code');
        error.statusCode = 400;
        throw error;
      }
      if (user.passwordResetOtpExpires && user.passwordResetOtpExpires < new Date()) {
        const error = new Error('OTP code has expired. Please request a new one.');
        error.statusCode = 400;
        throw error;
      }
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.passwordResetOtp = null;
    user.passwordResetOtpExpires = null;
    await user.save({ validateModifiedOnly: true });

    return { success: true, message: 'Password updated successfully. You can now log in.' };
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

    await User.findByIdAndDelete(user._id);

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
    // Resume URL is loaded only to calculate the complete score; omit it from
    // the returned public profile object.
    const user = await User.findById(userId).select(`${PUBLIC_PROFILE_FIELDS} resumeUrl privacyPreferences`);
    if (!user || user.privacyPreferences?.publicProfile === false) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }
    await synchronizeCompletion(user);
    const profile = sanitizePublicProfile(user);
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
      'resumeFileId',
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
        updateData[key] = typeof safeData[key] === 'string' && key === 'name' ? safeData[key].trim() : safeData[key];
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
    const user = await User.findById(userId);
    if (!user) {
      const error = new Error('User not found');
      error.statusCode = 404;
      throw error;
    }
    const now = new Date();
    user.refreshTokens = keepRefreshToken
      ? (user.refreshTokens || []).filter((token) => token.token === keepRefreshToken && token.expiresAt > now)
      : [];
    await user.save();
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
    const filter = { role, completionPercentage: { $gte: 100 } };

    if (roleTag && roleTag !== 'All') {
      filter.roleTag = roleTag;
    }

    if (college) {
      filter.college = new RegExp(college, 'i');
    }

    if (skill) {
      filter['skills.name'] = new RegExp(skill, 'i');
    }

    if (search) {
      const regex = new RegExp(search, 'i');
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
        .select(DIRECTORY_PROFILE_FIELDS)
        .sort({ displayOrder: 1, createdAt: 1 })
        .skip(skip)
        .limit(Number(limit)),
      User.countDocuments(filter),
    ]);

    return {
      users: users.map(sanitizeDirectoryUser),
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

};
