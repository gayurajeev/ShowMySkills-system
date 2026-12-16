import mongoose from 'mongoose';

const user = { type: mongoose.Schema.Types.ObjectId, ref: 'User' };
const schema = new mongoose.Schema({
  userId: { ...user, required: true, immutable: true },
  requestedRole: { type: String, required: true, immutable: true, enum: ['admin','ambassador'] },
  identity: { type: String, select: false, index: true },
  reason: { type: String, trim: true },
  source: { type: String, enum: ['student','direct','bootstrap','legacy'], default: 'student' },
  submittedAt: Date,
  status: { type: String, required: true, enum: ['pending','approved','rejected','revoked'], default: 'pending' },
  reviewedBy: user, reviewedAt: Date, rejectionReason: String,
  revokedBy: user, revokedAt: Date, revocationReason: String,
  legacyId: mongoose.Schema.Types.ObjectId,
}, { timestamps: true });
schema.index({ identity:1, requestedRole:1 }, { unique:true, partialFilterExpression:{ identity:{ $type:'string' } } });
schema.index({ userId: 1, requestedRole: 1 }, { unique: true });
schema.index({ requestedRole: 1, status: 1, createdAt: -1 });
export const RoleApplication = mongoose.model('RoleApplication', schema);

const audit = new mongoose.Schema({
  actorId: user, targetUserId: user, action: { type: String, required: true },
  targetRole: String, previousRoles: [String], updatedRoles: [String],
  applicationId: mongoose.Schema.Types.ObjectId, reason: String, requestId: String,
  createdAt: { type: Date, default: Date.now, index: true },
});
audit.pre(/^(update|replace|delete|findOneAnd|bulkWrite)/, function () {
  throw new Error('Audit history is append-only');
});
export const Audit = mongoose.model('RoleAudit', audit);
