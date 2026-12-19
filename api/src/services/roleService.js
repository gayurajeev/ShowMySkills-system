import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { Audit, RoleApplication } from '../models/RoleApplication.js';
import { AdminApplication } from '../models/AdminApplication.js';
import CampusAmbassadorRequest from '../models/CampusAmbassadorRequest.js';
import Notification from '../models/Notification.js';
import { getMissingStudentProfileFields } from '../utils/profileCompletion.js';
import { authorize, fail } from './sessions.js';
import { emailService } from './emailService.js';

export const additional = ['admin','ambassador'];
const activeAdmin = { roles: 'admin', accountStatus: 'active', emailVerified: true, accountType: 'individual' };
const lock = mongoose.model('RoleLock', new mongoose.Schema({ _id: String, revision: Number }));
const transaction = async (actor, action, callback) => {
  await Promise.all([RoleApplication.init(), Audit.init(), lock.init()]);
  try {
    return await mongoose.connection.transaction(async session => {
      // A shared write serializes decisions, including two admins removing one another.
      await lock.updateOne({ _id: 'administration' }, { $inc: { revision: 1 } }, { upsert: true, session });
      if (actor?.role === 'admin') {
        const valid = await User.exists({ ...activeAdmin, _id: actor.id,
          refreshTokens: { $elemMatch: { _id: actor.sessionId, activeRole:'admin', mfa:true,
            expiresAt: { $gt:new Date() } } } }).session(session);
        if (!valid) fail('SESSION_REVOKED','Please sign in again.',401);
      }
      return callback(session);
    }, { readConcern:{ level:'snapshot' }, writeConcern:{ w:'majority' } });
  } catch (error) {
    if (error.statusCode === 403 || error.code === 'LAST_ADMIN_REMOVAL_FORBIDDEN') {
      await Audit.create({ action: 'denied.' + action, actorId: actor?.id, reason:error.code, requestId:actor?.requestId });
    }
    if (error.code === 11000) fail('APPLICATION_ALREADY_EXISTS','A conflicting decision or application already exists.',409);
    throw error;
  }
};

export function eligible(user) {
  authorize(user, 'student');
  const missing = getMissingStudentProfileFields(user);
  if (missing.length) fail('PROFILE_INCOMPLETE','Complete your Student profile first. Missing ' + missing.join(', '));
}
function meaningful(text) {
  if (typeof text !== 'string' || text.trim().length < 10 || text.length > 1000 || !/[a-z0-9]/i.test(text))
    fail('INVALID_REASON','Provide a reason of 10 to 1000 characters.',400);
  return text.trim();
}
async function protectLast(user, session) {
  if (user.roles.includes('admin') && user.accountStatus === 'active' &&
      !await User.exists({ ...activeAdmin, _id: { $ne:user._id } }).session(session))
    fail('LAST_ADMIN_REMOVAL_FORBIDDEN','At least one active administrator must remain.',409);
}
async function notify({ user, application, action }) {
  const { requestedRole: role, status, _id } = application;
  const label = role === 'admin' ? 'Admin' : 'Campus Ambassador';
  const title = label + ' access ' + (action === 'grant' ? 'granted' : status === 'pending' ? 'requested' : status);
  const recipients = [user];
  if (status === 'pending' || (role === 'admin' && status !== 'rejected')) {
    recipients.push(...await User.find({ ...activeAdmin, _id: { $ne:user._id } }).select('email name'));
  }
  const results = await Promise.allSettled(recipients.flatMap(recipient => {
    const self = String(recipient._id) === String(user._id);
    const link = self ? '/signup?role=' + role : '/admin/applications';
    const desc = (self ? 'Your' : user.email + ' —') + ' ' + title + '. ' +
      (application.revocationReason || application.rejectionReason || '');
    const editKey = ['access',_id,status,recipient._id].join('-');
    return [
      Notification.create({ user:recipient._id, title, desc, link, editKey }),
      emailService.sendEmail({ to:recipient.email, subject:title, template:'portal-access',
        idempotencyKey:editKey, data:{ name:recipient.name, desc, url:process.env.APP_URL + link } }),
    ];
  }));
  if (results.some(result => result.status === 'rejected')) console.warn('Portal access notification delivery failed');
}

export async function decide({ actor, action, userId, applicationId, role, reason }) {
  if (!['submit','grant','approve','reject','revoke','bootstrap'].includes(action) ||
      (['approve','reject'].includes(action) && !applicationId) ||
      (action === 'bootstrap' && (actor || role !== 'admin'))) fail('INVALID_ACTION','Invalid decision.',400);
  const result = await transaction(actor, action, async session => {
    const bootstrap = action === 'bootstrap';
    const submit = action === 'submit';
    if (!bootstrap && actor?.role !== (submit ? 'student' : 'admin')) fail('INVALID_ACTIVE_ROLE','Access denied.');
    let application;
    if (applicationId) {
      application = await RoleApplication.findById(applicationId).session(session);
      if (!application) fail('NOT_FOUND','Application not found.',404);
      userId = application.userId;
      role = application.requestedRole;
    }
    if (!additional.includes(role)) fail('INVALID_ROLE','Unknown role.',400);
    const user = await User.findById(submit ? actor.id : userId).session(session);
    if (!user?.roles?.includes('student')) fail('STUDENT_REQUIRED','A Student account is required.');
    const previousRoles = [...user.roles];
    if (submit && actor.sessionId && !user.refreshTokens.some(s => String(s._id) === actor.sessionId &&
      s.activeRole === 'student' && s.expiresAt > new Date())) fail('SESSION_REVOKED','Please sign in again.',401);
    const assigned = previousRoles.includes(role);
    if (bootstrap && assigned) return null;
    if (!application) application = await RoleApplication.findOne({ userId:user._id, requestedRole:role }).session(session);
    const self = String(actor?.id) === String(user._id);
    if (action === 'revoke' && assigned && role === 'admin') await protectLast(user,session);
    if (self && !submit) fail('SELF_REVIEW_FORBIDDEN','You cannot manage your own permissions.');
    const now = new Date();
    const revoked = action === 'revoke';
    const reject = action === 'reject';
    const grant = !submit && !reject && !revoked;
    if (submit || reject || revoked) reason = meaningful(reason);
    if (
      application &&
      (submit ||
        (application.status !== (revoked ? 'approved' : 'pending') &&
          !(grant && application.status === 'revoked')))
    )
      fail('APPLICATION_' + application.status.toUpperCase(),'This application is already ' + application.status + '.',409);
    if (!application) {
      // Preserve decisions for deleted/re-registered identities and unmapped legacy applications.
      if (await RoleApplication.exists({ identity:createHash('sha256').update(user.email).digest('hex'), requestedRole:role }).session(session) ||
          (role === 'admin' ? await AdminApplication.exists({ email:user.email }).session(session)
            : await CampusAmbassadorRequest.exists({ user:user._id }).session(session)))
        fail('APPLICATION_ALREADY_EXISTS','Previous application found. Contact support.',409);
      application = new RoleApplication({ userId:user._id, requestedRole:role, identity:createHash('sha256').update(user.email).digest('hex'),
        source:submit ? 'student' : bootstrap ? 'bootstrap' : 'direct',
        ...(submit && { submittedAt:now, reason }) });
    }
    if (revoked) {
      if (!assigned) fail('ROLE_NOT_ASSIGNED','Role is not assigned.',409);
      Object.assign(application, { status:'revoked', revokedBy:actor.id, revokedAt:now, revocationReason:reason });
      await User.updateOne({ _id:user._id }, { $pull:{ roles:role, refreshTokens:{ activeRole:role } } }, { session });
    } else {
      if (assigned) fail('ROLE_ALREADY_ASSIGNED','Already approved.',409);
      if (!reject) eligible(user);
      if (!submit) {
        Object.assign(application, { status:reject ? 'rejected' : 'approved', reviewedAt:now, reviewedBy:actor?.id });
        if (reject) application.rejectionReason = reason;
        else await User.updateOne({ _id:user._id }, { $addToSet:{ roles:role } }, { session });
      }
    }
    // Also acquire a user write conflict on submission, so eligibility cannot go stale.
    await User.updateOne({ _id:user._id }, { $set:{ updatedAt:now,
      ...(role === 'ambassador' && { ambassadorStatus:application.status }) } }, { session });
    await application.save({ session });
    const updatedRoles = revoked ? previousRoles.filter(r => r !== role) :
      application.status === 'approved' ? [...previousRoles, role] : previousRoles;
    const event = { actorId:actor?.id, targetUserId:user._id, targetRole:role, previousRoles, updatedRoles,
      applicationId:application._id, reason, requestId:actor?.requestId };
    await Audit.create([{ ...event, action:'role.' + action }], { session });
    if (revoked) await Audit.create([{ ...event, action:'sessions.revoked' }], { session });
    return { application, user, action };
  });
  if (result) await notify(result).catch(() => console.warn('Unable to dispatch role notifications'));
  return result?.application;
}

export function changeAccount(actor, id, status, reason) {
  return transaction(actor,status,async session => {
    const user = await User.findById(id).session(session);
    if (!user?.accountType) fail('NOT_FOUND','Account unavailable.',404);
    if (status !== 'active') await protectLast(user,session);
    if (status === 'delete') {
      if (String(actor.id) !== String(id)) fail('INVALID_ACCOUNT','Deletion requires account verification.');
      await User.deleteOne({ _id:id }, { session });
    } else {
      if (actor.role !== 'admin' || String(actor.id) === String(id)) fail('SELF_REVIEW_FORBIDDEN','Access denied.');
      if (!['active','suspended','disabled'].includes(status)) fail('INVALID_STATUS','Invalid status.',400);
      if (user.accountStatus === status) fail('UNCHANGED','Status already set.',409);
      await User.updateOne({ _id:id }, { $set:{ accountStatus:status, refreshTokens:[] }, $inc:{ authVersion:1 } }, { session });
    }
    await Audit.create([{ actorId:actor.id, targetUserId:id, action:'account.' + status, reason:meaningful(reason),
      previousRoles:user.roles, updatedRoles:status === 'delete' ? [] : user.roles, requestId:actor.requestId }], { session });
    return { status };
  });
}
