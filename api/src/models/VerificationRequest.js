import mongoose from 'mongoose';

const auditHistoryEntrySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: [
        'submitted',
        'resubmitted',
        'approved',
        'rejected',
        'on_hold',
        'graduation_year_updated',
        'message_sent',
      ],
      required: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorRole: {
      type: String,
      default: '',
    },
    previousStatus: {
      type: String,
      default: '',
    },
    nextStatus: {
      type: String,
      default: '',
    },
    graduationYear: {
      type: Number,
      default: null,
    },
    note: {
      type: String,
      default: '',
    },
    internalNote: {
      type: String,
      default: '',
    },
    isInternal: {
      type: Boolean,
      default: false,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const verificationDocumentSchema = new mongoose.Schema(
  {
    side: {
      type: String,
      enum: ['front', 'back', 'combined', 'document'],
      default: 'document',
    },
    label: {
      type: String,
      default: '',
    },
    docName: {
      type: String,
      default: '',
    },
    docMimeType: {
      type: String,
      default: '',
    },
    docSizeBytes: {
      type: Number,
      default: 0,
    },
    docUrl: {
      type: String,
      default: '',
    },
    docFileId: {
      type: String,
      default: '',
    },
    storageProvider: {
      type: String,
      enum: ['', 'centralized', 'legacy'],
      default: '',
    },
  },
  { _id: false }
);

const verificationRequestSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['student', 'company', 'college'],
      required: true,
    },
    type: {
      type: String,
      enum: [
        'College ID Document',
        'Corporate Entity Verification',
        'Skill Assessment Proof',
        'Email Verification',
        'Phone Verification',
      ],
      required: true,
    },
    institution: {
      type: String,
      default: '',
    },
    department: {
      type: String,
      default: '',
    },
    collegeIdCode: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    studentSuppliedGraduationYear: {
      type: Number,
      default: null,
    },
    graduationYear: {
      type: Number,
      default: null,
    },
    confirmedGraduationYear: {
      type: Number,
      default: null,
    },
    docName: {
      type: String,
      default: '',
    },
    docMimeType: {
      type: String,
      default: '',
    },
    docSizeBytes: {
      type: Number,
      default: 0,
    },
    docUrl: {
      type: String,
      default: '',
    },
    docFileId: {
      type: String,
      default: '',
    },
    storageProvider: {
      type: String,
      enum: ['', 'centralized', 'legacy'],
      default: '',
    },
    documents: {
      type: [verificationDocumentSchema],
      default: [],
    },
    notes: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'on_hold', 'approved', 'rejected'],
      default: 'pending',
    },
    holdReason: {
      type: String,
      default: '',
    },
    rejectionReason: {
      type: String,
      default: '',
    },
    latestAdminMessage: {
      type: String,
      default: '',
    },
    latestAdminMessageAt: {
      type: Date,
      default: null,
    },
    changesRequested: {
      type: Boolean,
      default: false,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    auditHistory: {
      type: [auditHistoryEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

verificationRequestSchema.index({ user: 1, type: 1 });
verificationRequestSchema.index({ status: 1, createdAt: 1 });
verificationRequestSchema.index({ role: 1, status: 1, createdAt: 1 });

export const VerificationRequest =
  mongoose.models.VerificationRequest ||
  mongoose.model('VerificationRequest', verificationRequestSchema);
export default VerificationRequest;
