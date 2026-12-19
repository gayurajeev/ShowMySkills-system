import { randomBytes, createHmac } from 'node:crypto';
import { Audit } from '../models/RoleApplication.js';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User, { validRoles } from '../models/User.js';
import { sanitizeUserForClient } from '../utils/roleSettingsPolicy.js';

const options = { issuer: 'showmyskills-api', audience: 'showmyskills-web' };
export const fail = (code, message, statusCode = 403) => {
  throw Object.assign(new Error(message), { code, statusCode });
};
export const digest = token => createHmac('sha256',process.env.JWT_REFRESH_SECRET || resolveJwtSecret()).update(token).digest('hex');
export function resolveJwtSecret() {
  const key = process.env.JWT_SECRET || 'dev_secret_key_showmyskills_2026';
  if (process.env.NODE_ENV === 'production' && (key.length < 32 || key === 'dev_secret_key_showmyskills_2026' ||
    key === 'replace-this-with-a-long-random-secret-before-deployment')) throw new Error('Invalid JWT_SECRET');
  return key;
}
export function authorize(user, role) {
  if (!user || !validRoles(user.accountType, user.roles) || !user.roles.includes(role))
    fail('INVALID_ACTIVE_ROLE', 'Access to this portal has not been granted.');
  if (user.accountStatus !== 'active') fail('ACCOUNT_INACTIVE', 'This account is inactive.');
  if (!user.emailVerified) fail('EMAIL_NOT_VERIFIED', 'Verify your email before signing in.');
}
const revoked = () => fail('SESSION_REVOKED', 'Please sign in again.', 401);
export function scoped(user, activeRole) {
  return { ...sanitizeUserForClient(user), id: String(user._id), role: activeRole, activeRole };
}
function pair(user, session) {
  const accessToken = jwt.sign({
    sub: String(user._id), activeRole: session.activeRole, sessionId: String(session._id),
    authVersion: user.authVersion,
  }, resolveJwtSecret(), { ...options, expiresIn: '15m', algorithm: 'HS256' });
  const refreshToken = randomBytes(48).toString('base64url');
  session.token = digest(refreshToken);
  return { accessToken, token: accessToken, refreshToken };
}
function current(user, role) {
  return { _id: user._id, roles: role, authVersion: user.authVersion, accountStatus: 'active', emailVerified: true };
}
const hasAdminPortalVerification = (user) =>
  Array.isArray(user?.otpVerifiedPortals) && user.otpVerifiedPortals.includes('admin');

export async function generateTokenPair(user, activeRole = user.role, mfa = false, previous = null) {
  authorize(user, activeRole);
  if (activeRole === 'admin' && !mfa && !hasAdminPortalVerification(user)) {
    fail('MFA_REQUIRED', 'Complete administrator verification.');
  }
  const session = { _id: new mongoose.Types.ObjectId(), activeRole, mfa,
    authenticatedAt: previous?.authenticatedAt || new Date(), expiresAt: new Date(Date.now() + 7*86400000) };
  const tokens = pair(user, session);
  if (previous) {
    await mongoose.connection.transaction(async db => {
      const result = await User.updateOne({ ...current(user, activeRole),
        refreshTokens: { $elemMatch: { _id:previous.sessionId, activeRole:previous.role, expiresAt:{ $gt:new Date() } } }
      }, { $set:{ 'refreshTokens.$[old]':session } }, { session:db, arrayFilters:[{ 'old._id':previous.sessionId }] });
      if (!result.modifiedCount) revoked();
      await Audit.create([{ actorId:user._id, targetUserId:user._id, action:'switch.' + previous.role,
        targetRole:activeRole }], { session:db });
    });
    return tokens;
  }
  const result = await User.updateOne(current(user, activeRole),
    { $push: { refreshTokens: { $each: [session], $slice: -10 } } });
  if (!result.modifiedCount) revoked();
  return tokens;
}
export async function refreshAccessToken(token) {
  if (typeof token !== 'string' || token.length !== 64) revoked();
  const hash = digest(token);
  const user = await User.findOne({ 'refreshTokens.token': hash });
  const session = user?.refreshTokens.find(s => s.token === hash);
  if (!session || session.expiresAt <= new Date()) revoked();
  const { activeRole } = session;
  authorize(user, activeRole);
  if (activeRole === 'admin' && !session.mfa && !hasAdminPortalVerification(user)) revoked();
  const tokens = pair(user, session);
  // Compare-and-swap prevents two concurrent refreshes from redeeming the same secret.
  const result = await User.updateOne({ ...current(user, activeRole),
    refreshTokens: { $elemMatch: { _id: session._id, token: hash, expiresAt: { $gt: new Date() } } },
  }, { $set: { 'refreshTokens.$[old].token': session.token } }, { arrayFilters:[{ 'old.token':hash }] });
  if (!result.modifiedCount) revoked();
  return { ...tokens, user: scoped(user, activeRole) };
}
export async function resolveSession(token) {
  const claims = jwt.verify(token, resolveJwtSecret(), { ...options, algorithms: ['HS256'] });
  const { sub, sessionId, activeRole, authVersion } = claims;
  if (!sessionId || !sub || !Number.isInteger(authVersion)) revoked();
  const user = await User.findOne({ _id: sub, authVersion, roles: activeRole,
    refreshTokens: { $elemMatch: { _id: sessionId, activeRole, expiresAt: { $gt: new Date() } } }
  }).select('accountType roles accountStatus emailVerified email roleTag otpVerifiedPortals refreshTokens').lean();
  if (!user) revoked();
  authorize(user, activeRole);
  const session = user.refreshTokens.find(entry => String(entry._id) === sessionId);
  if (!session) revoked();
  if (activeRole === 'admin' && !session.mfa && !hasAdminPortalVerification(user)) revoked();
  return { id: sub, email: user.email, role: activeRole, activeRole, sessionId,
    roleTag: user.roleTag, authenticatedAt: session.authenticatedAt, mfa: session.mfa };
}
