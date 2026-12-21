import mongoose from 'mongoose';

export function validRoles(type, roles) {
  if (!Array.isArray(roles) || new Set(roles).size !== roles.length) return false;
  if (type === 'company') return roles.length === 1 && roles[0] === 'company';
  return type === 'individual' && roles.includes('student') &&
    roles.every(role => ['student', 'admin', 'ambassador'].includes(role));
}


const projectSchema = new mongoose.Schema(
  {
    id: { type: String },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    tags: { type: [String], default: [] },
    verified: { type: Boolean, default: false },
    repoUrl: { type: String, default: '' },
    liveUrl: { type: String, default: '' },
    fileId: { type: String, default: null },
    mediaUrl: { type: String, default: null },
  },
  { _id: false }
);

const skillSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    level: {
      type: String,
      enum: ['beginner', 'intermediate', 'advanced', 'expert'],
      default: 'intermediate',
    },
    endorsedCount: { type: Number, default: 0 },
  },
  { _id: false }
);

const certificationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    issuingOrganization: { type: String, default: '' },
    validationDate: { type: Date },
    certificateFile: { type: String, default: '' },
    certificateFileId: { type: String, default: null },
    isVerified: { type: Boolean, default: false },
  },
  { _id: false }
);

const achievementSchema = new mongoose.Schema(
  {
    achievement: { type: String, required: true },
    year: { type: Number },
    proofFile: { type: String, default: '' },
    proofFileId: { type: String, default: null },
  },
  { _id: false }
);

const metricSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    value: { type: Number, required: true },
    color: { type: String, default: '#4B9C93' },
  },
  { _id: false }
);

export const STUDENT_EXPERIENCE_LEVELS = [
  'Student',
  'Fresher',
  'Freelancer',
  'Personal Projects',
  'Internship Experience',
  'Entry-level',
  'Experienced',
];

export const LEGACY_EXPERIENCE_LEVELS = ['Beginner', 'Intermediate'];

export const ALLOWED_EXPERIENCE_LEVELS = [
  ...STUDENT_EXPERIENCE_LEVELS,
  ...LEGACY_EXPERIENCE_LEVELS,
  '',
];

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    password: {
      type: String,
      required: true,
    },
    googleSubject: {
      type: String,
      select: false,
      unique: true,
      sparse: true,
    },
    accountType: { type: String, enum: ['individual', 'company'], required: true, immutable: true },
    roles: { type: [String], default: undefined, required: true, validate: {
      validator(values) { return validRoles(this.accountType, values); },
      message: 'Invalid account role combination',
    } },
    accountStatus: { type: String, enum: ['active','suspended','disabled'], default: 'active', required: true },
    authVersion: { type: Number, default: 0 },
    verificationAttempts: { type: Number, default: 0, select: false },
    resetAttempts: { type: Number, default: 0, select: false },
    // Compatibility projection for profile and directory readers. Never grants access.
    role: {
      type: String,
      enum: ['student', 'company', 'college', 'admin'],
      default: 'student',
    },
    // Student community tag. Default is 'Student' (hidden in UI); special tags
    // are Contributor, Promoter, Ambassador, Maintainer, and Admin.
    roleTag: {
      type: String,
      enum: ['Student', 'Contributor', 'Promoter', 'Ambassador', 'Maintainer', 'Admin'],
      default: 'Student',
    },
    ambassadorStatus: {
      type: String,
      enum: ['none', 'pending', 'approved', 'rejected', 'revoked'],
      default: 'none',
    },
    ambassadorCompanyName: {
      type: String,
      trim: true,
      default: '',
    },
    ambassadorCompanyEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    ambassadorCompanyEmailVerified: {
      type: Boolean,
      default: false,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    headline: {
      type: String,
      default: '',
    },
    bio: {
      type: String,
      default: '',
    },
    dob: {
      type: Date,
      default: null,
    },
    location: {
      type: String,
      default: '',
    },
    profileIcon: {
      type: String,
      default: null,
    },
    profilePhotoFaceVerified: {
      type: Boolean,
    },
    profileIconFileId: {
      type: String,
      default: null,
    },

    // Student specific attributes
    college: {
      type: String,
      trim: true,
      default: '',
    },
    course: {
      type: String,
      default: '',
    },
    branch: {
      type: String,
      default: '',
    },
    graduationYear: {
      type: Number,
      default: null,
    },
    experienceLevel: {
      type: String,
      enum: ALLOWED_EXPERIENCE_LEVELS,
      default: '',
    },
    collegeId: {
      type: String,
      trim: true,
      default: '',
    },
    collegeIdDocument: {
      type: String,
      default: null,
    },
    collegeIdDocumentFileId: {
      type: String,
      default: null,
    },
    collegeIdVerified: {
      type: Boolean,
      default: false,
    },
    collegeIdVerifiedAt: {
      type: Date,
      default: null,
    },
    studentVerificationStatus: {
      type: String,
      enum: ['not_submitted', 'pending', 'on_hold', 'approved', 'rejected'],
      default: 'not_submitted',
    },
    graduationYearVerified: {
      type: Boolean,
      default: false,
    },
    graduationYearVerifiedAt: {
      type: Date,
      default: null,
    },
    graduationYearVerifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    pendingVerificationActionCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    verificationExpiresAt: {
      type: Date,
      default: null,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerificationOtp: {
      type: String,
      default: null,
    },
    emailVerificationOtpExpires: {
      type: Date,
      default: null,
    },
    passwordResetOtp: {
      type: String,
      default: null,
    },
    passwordResetOtpExpires: {
      type: Date,
      default: null,
    },

    // Portfolio, Reputation & Skills
    skills: {
      type: [skillSchema],
      default: [],
    },
    primarySkills: {
      type: [String],
      default: [],
    },
    interests: {
      type: [String],
      default: [],
    },
    projects: {
      type: [projectSchema],
      default: [],
    },
    certifications: {
      type: [certificationSchema],
      default: [],
    },
    achievements: {
      type: [achievementSchema],
      default: [],
    },
    metrics: {
      type: [metricSchema],
      default: [],
    },
    reputationScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    starCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    topPercentile: {
      type: String,
      default: '',
    },
    completionPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    resumeUrl: {
      type: String,
      default: '',
    },
    resumeFileId: {
      type: String,
      default: null,
    },
    applicationResumes: [
      {
        url: { type: String, required: true },
        fileId: { type: String, default: null },
        originalName: { type: String, default: '' },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    portfolioUrl: {
      type: String,
      default: '',
    },
    githubUrl: {
      type: String,
      default: '',
    },
    linkedinUrl: {
      type: String,
      default: '',
    },
    openToWorkMessage: {
      type: String,
      default: 'Open to internships and full-time opportunities',
    },

    // Company specific embedded profile
    companyProfile: {
      companyName: { type: String, default: '' },
      logo: { type: String, default: '' },
      logoFileId: { type: String, default: null },
      backgroundImage: { type: String, default: '' },
      backgroundImageFileId: { type: String, default: null },
      tagline: { type: String, default: '' },
      aboutCompany: { type: String, default: '' },
      establishedYear: { type: Number },
      industryType: { type: String, default: '' },
      companySize: { type: String, default: '' },
      website: { type: String, default: '' },
      linkedin: { type: String, default: '' },
      isVerified: { type: Boolean, default: false },
      awards: [
        {
          name: String,
          receivedYear: Number,
          category: String,
          certificateFile: String,
          certificateFileId: String,
        },
      ],
      certifications: [
        {
          name: String,
          issuingBody: String,
          validationDate: Date,
          certificateFile: String,
          certificateFileId: String,
        },
      ],
      defaultApplicationQuestions: [
        {
          _id: false,
          id: { type: String, required: true },
          prompt: { type: String, required: true, trim: true },
          type: {
            type: String,
            enum: ['short_text', 'long_text', 'yes_no', 'multiple_choice'],
            required: true,
          },
          required: { type: Boolean, default: false },
          options: { type: [String], default: [] },
          order: { type: Number, default: 0 },
        },
      ],
    },

    // College specific embedded profile
    collegeProfile: {
      collegeName: { type: String, default: '' },
      aboutCollege: { type: String, default: '' },
      establishedYear: { type: Number },
      collegeType: { type: String, default: '' },
      pincode: { type: String, default: '' },
      departments: { type: [String], default: [] },
      courses: { type: [String], default: [] },
      numberOfStudents: { type: Number, default: 0 },
      numberOfDepartments: { type: Number, default: 0 },
      placementRate: { type: Number, default: 0 },
      studentsPlaced: { type: Number, default: 0 },
      companiesVisited: { type: Number, default: 0 },
      highestPackage: { type: String, default: '' },
      averagePackage: { type: String, default: '' },
      internshipParticipation: { type: Number, default: 0 },
      website: { type: String, default: '' },
      linkedin: { type: String, default: '' },
    },

    // User preferences
    notificationPreferences: {
      applicationUpdates: { type: Boolean, default: true },
      recruiterMessages: { type: Boolean, default: true },
      weeklyInternshipsDigest: { type: Boolean, default: true },
      marketingEmails: { type: Boolean, default: false },
      securityAlerts: { type: Boolean, default: true },
      adminAccessRequests: { type: Boolean, default: true },
      verificationReviews: { type: Boolean, default: true },
      supportTickets: { type: Boolean, default: true },
    },
    privacyPreferences: {
      publicProfile: { type: Boolean, default: true },
      showScoresToRecruiters: { type: Boolean, default: true },
      allowDirectMessages: { type: Boolean, default: true },
      showPhoneNumber: { type: Boolean, default: true },
      showPhoneInPortfolio: { type: Boolean, default: true },
      showResumeInPortfolio: { type: Boolean, default: true },
    },
    twoFactorEnabled: {
      type: Boolean,
      default: false,
    },
    twoFactorConfirmedAt: {
      type: Date,
      select: false,
    },
    otpVerifiedPortals: {
      type: [String],
      default: [],
    },
    isFirstLoginAdmin: {
      type: Boolean,
      default: true,
    },
    isFirstLoginAmbassador: {
      type: Boolean,
      default: true,
    },
    refreshTokens: [
      {
        token: { type: String, required: true },
        activeRole: String,
        authenticatedAt: Date,
        mfa: Boolean,
        expiresAt: { type: Date, required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  }
);

userSchema.index({ 'refreshTokens.token':1 },{ sparse:true });
userSchema.index({ roles:1, accountStatus:1 });
userSchema.index({
  name: 'text',
  college: 'text',
  headline: 'text',
  'skills.name': 'text',
});

// Normalize legacy/case-variant community tags on document saves.
userSchema.pre('validate', function normalizeLegacyRoleTag() {
  if (this.accountType) this.role = this.accountType === 'company' ? 'company' : 'student';
  const canonicalTags = {
    student: 'Student',
    contributor: 'Contributor',
    promoter: 'Promoter',
    ambassador: 'Ambassador',
    maintainer: 'Maintainer',
    admin: 'Admin',
  };

  if (this.role !== 'student') {
    if (this.roleTag) this.roleTag = null;
  } else if (this.roleTag) {
    const key = String(this.roleTag).trim().toLowerCase();
    this.roleTag = canonicalTags[key] || 'Student';
  }
});

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export default User;
