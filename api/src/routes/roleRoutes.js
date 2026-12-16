import { Router } from 'express';
import mongoose from 'mongoose';
import { authMiddleware, requireActiveRole, requireRecent } from '../middleware/authMiddleware.js';
import { submissionRateLimiter } from '../middleware/security.js';
import { RoleApplication, Audit } from '../models/RoleApplication.js';
import { decide, changeAccount, additional } from '../services/roleService.js';
import { fail } from '../services/sessions.js';
import { calculateProfileCompletion } from '../utils/profileCompletion.js';

export const applications = Router();
export const management = Router();
const respond = fn => async (req,res,next) => {
  try {
    if (req.params.id && !mongoose.isObjectIdOrHexString(req.params.id)) fail('INVALID_ID','Invalid ID.',400);
    const data = await fn(req, { ...req.user, requestId:req.id });
    res.json({ success:true, data });
  } catch(error) { next(error); }
};
const confirm = req => {
  if (req.body?.confirmed !== true) fail('CONFIRMATION_REQUIRED','Confirm this action.',400);
};

applications.use(authMiddleware,requireActiveRole('student'));
applications.get('/me',respond(req => RoleApplication.find({ userId:req.user.id }).select('-reviewedBy -revokedBy')));
applications.post('/:role',submissionRateLimiter,respond((req,actor) =>
  decide({ actor, action:'submit', role:req.params.role, reason:req.body.reason })));

management.use(requireActiveRole('admin'));
management.get('/role-applications',respond(async req => {
  const { role, status } = req.query;
  const filter = {};
  if (additional.includes(role)) filter.requestedRole = role;
  if (['pending','approved','rejected','revoked'].includes(status)) filter.status = status;
  const rows = await RoleApplication.find(filter).sort({ createdAt:-1 }).skip(offset(req)).limit(50)
    .populate('userId','name email emailVerified accountStatus roles headline college course branch graduationYear skills primarySkills profileIcon location resumeUrl')
    .populate('reviewedBy revokedBy','name email').lean();
  return rows.map(row => ({ ...row, completion:row.userId ? calculateProfileCompletion(row.userId) : null }));
}));
function offset(req) {
  return Math.max(0, parseInt(req.query.page,10) - 1 || 0)*50;
}
management.get('/audit-logs',respond(req => Audit.find().sort({createdAt:-1}).skip(offset(req)).limit(50)
  .populate('actorId targetUserId','name email')));
for (const action of ['approve','reject']) {
  management.post('/role-applications/:id/' + action, requireRecent, respond((req,actor) => {
    confirm(req);
    return decide({ actor, action, applicationId:req.params.id, reason:action === 'reject' ? req.body.reason : undefined });
  }));
}
for (const action of ['grant','revoke']) {
  management.post('/users/:id/roles/' + action, requireRecent, respond((req,actor) => {
    confirm(req);
    return decide({ actor, action, userId:req.params.id, role:req.body.role,
      reason:action === 'revoke' ? req.body.reason : undefined });
  }));
}
management.post('/users/:id/status', requireRecent, respond((req,actor) => {
  confirm(req);
  if (req.body.status === 'delete') fail('INVALID_STATUS','Invalid account status.',400);
  return changeAccount(actor,req.params.id,req.body.status,req.body.reason);
}));
