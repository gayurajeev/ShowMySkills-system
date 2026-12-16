import { createHash } from 'node:crypto';
import 'dotenv/config';
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';
import User, { validRoles } from '../models/User.js';
import { AdminApplication } from '../models/AdminApplication.js';
import CampusAmbassadorRequest from '../models/CampusAmbassadorRequest.js';
import { RoleApplication, Audit } from '../models/RoleApplication.js';
import { getMissingStudentProfileFields } from '../utils/profileCompletion.js';


const normalize = value => String(value || '').trim().toLowerCase();
export async function migrateRoles(apply = false) {
  const users = await User.collection.find({}, { projection:{ password:0, refreshTokens:0 } }).toArray();
  const byEmail = new Map();
  const byId = new Map();
  const report = { mode:apply ? 'apply' : 'dry-run', before:{}, after:{}, isolated:[], conflicts:[],
    candidates:0, applications:0, unchanged:0, legacyAdmins:[], ambassadorTags:[] };
  const count = (map,key) => { map[key] = (map[key] || 0) + 1; };
  for (const user of users) {
    const id = String(user._id);
    byId.set(id,user);
    const email = normalize(user.email);
    if (!byEmail.has(email)) byEmail.set(email,[]);
    byEmail.get(email).push(user);
    count(report.before,user.roles?.join?.('+') || user.role);
    if (user.role === 'admin') report.legacyAdmins.push({ id, hasCollege:Boolean(user.college), verified:user.emailVerified });
    if (user.roleTag === 'Ambassador' && user.ambassadorStatus !== 'approved' && !user.roles) report.ambassadorTags.push(id);
  }
  const history = new Map();
  const blocked = new Set();
  function conflict(id,problem) {
    blocked.add(String(id));
    report.conflicts.push({id:String(id),problem});
  }
  for (const [role,model] of [['admin',AdminApplication],['ambassador',CampusAmbassadorRequest]]) {
    for await (const record of model.collection.find({})) {
      const user = role === 'admin' ? byEmail.get(normalize(record.email))?.[0] : byId.get(String(record.user));
      if (!user) {
        conflict(record._id,'Unlinked ' + role + ' application. Resolve ownership before enabling applications.');
        continue;
      }
      const key = user._id + ':' + role;
      if (history.has(key)) conflict(user._id,'Multiple ' + role + ' decisions. Reconcile from retained originals.');
      history.set(key,record);
    }
  }
  const plans = [];
  for (const user of users) {
    const id = String(user._id);
    const email = normalize(user.email);
    if (!/^[^@\s]+@[^@\s]+$/.test(email) || byEmail.get(email).length !== 1) conflict(id,'Invalid or duplicate normalized email');
    if (user.role === 'college') {
      report.isolated.push(id);
      count(report.after,'college');
      continue;
    }
    if (user.roles !== undefined || user.accountType !== undefined) {
      if (!validRoles(user.accountType,user.roles) || email !== user.email ||
        !['active','suspended','disabled'].includes(user.accountStatus) || !Number.isInteger(user.authVersion))
        conflict(id,'Invalid expanded account');
      report.unchanged++;
      count(report.after,Array.isArray(user.roles) ? user.roles.join('+') : 'invalid');
      continue;
    }
    if (!['company','student','admin'].includes(user.role)) conflict(id,'Unknown legacy role');
    const company = user.role === 'company';
    const roles = [company ? 'company' : 'student'];
    const accountType = company ? 'company' : 'individual';
    const accountStatus = user.accountStatus ?? 'active';
    if (!['active','disabled','suspended'].includes(accountStatus) || user.isSuspended || user.disabled || user.isActive === false)
      conflict(id,'Check account status');
    if (user.role === 'admin') {
      if (!user.emailVerified || getMissingStudentProfileFields(user).length)
        conflict(id,'Verify admin identity and complete Student profile before migration');
      roles.push('admin');
    }
    const applications = [];
    for (const requestedRole of ['admin','ambassador']) {
      const record = history.get(id + ':' + requestedRole);
      const flag = requestedRole === 'ambassador' && user.ambassadorStatus !== 'none' ? user.ambassadorStatus : null;
      const status = record?.status || flag;
      if (!status) continue;
      if (company || !['pending','approved','rejected','revoked'].includes(status) ||
          (flag && flag !== status) ||
          (requestedRole === 'admin' && (status === 'approved') !== (user.role === 'admin')))
        conflict(id,'Conflicting ' + requestedRole + ' history');
      if (requestedRole === 'ambassador' && status === 'approved') roles.push('ambassador');
      applications.push({ userId:user._id, requestedRole, identity:createHash('sha256').update(email).digest('hex'), source:'legacy', status,
        legacyId:record?._id, reason:record?.reason || record?.notes, submittedAt:record?.createdAt,
        reviewedBy:record?.reviewedBy, reviewedAt:record?.reviewedAt,
        rejectionReason:status === 'rejected' ? record?.reviewNote || record?.reviewNotes : undefined });
    }
    if (!validRoles(accountType,roles)) conflict(id,'Invalid role combination');
    if (blocked.has(id)) { count(report.after,'blocked'); continue; }
    const fields = { email, roles, accountType, accountStatus, role:roles[0], authVersion:1,
      refreshTokens:[], verificationAttempts:0, resetAttempts:0 };
    count(report.after,roles.join('+'));
    report.applications += applications.length;
    plans.push({user,fields,applications});
  }
  report.candidates = plans.length;
  if (!apply || report.conflicts.length) return report;
  await RoleApplication.createIndexes();
  await User.createIndexes();
  for (const {user,fields,applications} of plans) {
    await mongoose.connection.transaction(async session => {
      const result = await User.collection.updateOne({ _id:user._id, role:user.role, email:user.email,
        roles:{ $exists:false } }, { $set:fields }, { session });
      if (!result.modifiedCount) throw new Error('User changed during migration. Stop writes and rerun.');
      if (applications.length) await RoleApplication.insertMany(applications,{session});
      await Audit.create([{ action:'migration.' + user.role, targetUserId:user._id,
        previousRoles:[user.role], updatedRoles:fields.roles }],{session});
    });
  }
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await mongoose.connect(process.env.MONGODB_URI,{autoCreate:false,autoIndex:false});
    const report = await migrateRoles(process.argv.includes('--apply'));
    console.log(JSON.stringify(report,null,2));
    if (report.conflicts.length) process.exitCode = 2;
  } finally { await mongoose.disconnect(); }
}
