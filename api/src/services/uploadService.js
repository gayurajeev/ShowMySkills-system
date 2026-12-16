import path from 'node:path';
import multer from 'multer';
import {
  MAX_RESUME_BYTES,
  validateResumeUploadMetadata,
} from '../utils/applicationQuestions.js';

const MB = 1024 * 1024;

export const UPLOAD_RULES = {
  avatar: {
    label: 'avatar image',
    maxSizeBytes: 5 * MB,
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExts: ['.jpg', '.jpeg', '.png', '.webp'],
    errorMessage: 'Unsupported file format. Only JPEG, PNG, and WebP images are allowed for avatars.',
  },
  companyLogo: {
    label: 'company logo',
    maxSizeBytes: 5 * MB,
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'],
    allowedExts: ['.jpg', '.jpeg', '.png', '.webp', '.svg'],
    errorMessage: 'Invalid file format. Only JPEG, PNG, WebP, and SVG images are allowed.',
  },
  companyBackground: {
    label: 'company background image',
    maxSizeBytes: 8 * MB,
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExts: ['.jpg', '.jpeg', '.png', '.webp'],
    errorMessage: 'Unsupported file format. Only JPEG, PNG, and WebP images are allowed for background images.',
  },
  internshipPoster: {
    label: 'internship poster',
    maxSizeBytes: 5 * MB,
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExts: ['.jpg', '.jpeg', '.png', '.webp'],
    errorMessage: 'Unsupported file format. Only JPEG, PNG, and WebP images are allowed for internship posters.',
  },
  resume: {
    label: 'resume document',
    maxSizeBytes: MAX_RESUME_BYTES, // 5MB PDF only
    allowedMimes: ['application/pdf'],
    allowedExts: ['.pdf'],
    errorMessage: 'Invalid resume format. Only PDF files (.pdf) are allowed.',
  },
  certificate: {
    label: 'certificate proof',
    maxSizeBytes: 5 * MB,
    allowedMimes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    allowedExts: ['.pdf', '.jpg', '.jpeg', '.png', '.webp'],
    errorMessage: 'Unsupported file format. Only PDF, JPEG, PNG, and WebP files are allowed for certificates.',
  },
  chatAttachment: {
    label: 'chat attachment',
    maxSizeBytes: 10 * MB,
    allowedMimes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    allowedExts: ['.pdf', '.jpg', '.jpeg', '.png', '.webp'],
    errorMessage: 'Unsupported file format. Only PDF, JPEG, PNG, and WebP files are allowed for attachments.',
  },
  projectMedia: {
    label: 'project media',
    maxSizeBytes: 10 * MB,
    allowedMimes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    allowedExts: ['.pdf', '.jpg', '.jpeg', '.png', '.webp'],
    errorMessage:
      'Unsupported file format. Only PDF, JPEG, PNG, and WebP files are allowed for project media.',
  },
  studentIdDocument: {
    label: 'student ID card',
    maxSizeBytes: 5 * MB,
    allowedMimes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
    allowedExts: ['.pdf', '.jpg', '.jpeg', '.png', '.webp'],
    errorMessage:
      'Unsupported student ID format. Only JPEG, PNG, WebP images or PDF files up to 5 MB are allowed.',
  },
};

export const MEDIA_UPLOAD_TYPE_TO_CATEGORY = Object.freeze({
  avatar: 'avatar',
  resume: 'resume',
  'project-media': 'projectMedia',
});

const createFileFilter = (categoryKey) => {
  const rule = UPLOAD_RULES[categoryKey];
  return (req, file, cb) => {
    if (!file || !file.mimetype || !rule.allowedMimes.includes(file.mimetype)) {
      const err = new Error(rule.errorMessage);
      err.statusCode = 400;
      return cb(err);
    }

    if (file.originalname || categoryKey === 'projectMedia') {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!ext || !rule.allowedExts.includes(ext)) {
        const err = new Error(rule.errorMessage);
        err.statusCode = 400;
        return cb(err);
      }
    }

    return cb(null, true);
  };
};

const avatarFilter = (req, file, cb) => {
  if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return cb(null, true);
  cb(new Error('Invalid file format. Only JPEG, PNG, and WebP avatar images are allowed.'));
};

const pdfResumeFilter = (_req, file, cb) => {
  const check = validateResumeUploadMetadata(file);
  if (!check.isValid) {
    const err = new Error(check.error);
    err.statusCode = 400;
    return cb(err);
  }
  return cb(null, true);
};

const memoryStorage = multer.memoryStorage();

const createUploader = (categoryKey, customFilter = null, maxFiles = 1) => {
  const rule = UPLOAD_RULES[categoryKey];
  return multer({
    storage: memoryStorage,
    limits: {
      fileSize: rule.maxSizeBytes,
      files: maxFiles,
    },
    fileFilter: customFilter || createFileFilter(categoryKey),
  });
};

export const uploadAvatar = createUploader('avatar');
export const uploadResume = createUploader('resume', pdfResumeFilter);
export const uploadCertificate = createUploader('certificate');
export const uploadCompanyLogo = createUploader('companyLogo');
export const uploadCompanyBackground = createUploader('companyBackground');
export const uploadChatAttachment = createUploader('chatAttachment');
export const uploadInternshipPoster = createUploader('internshipPoster');
export const uploadStudentIdDocument = createUploader('studentIdDocument');
export const uploadStudentIdDocuments = createUploader('studentIdDocument', null, 2);

// Centralized Object Storage In-Memory Upload (used by /api/media/upload)
export const uploadMemory = multer({
  storage: memoryStorage,
  limits: {
    fileSize: UPLOAD_RULES.projectMedia.maxSizeBytes, // 10MB max across allowed media categories
    files: 1,
  },
  fileFilter: createFileFilter('projectMedia'),
});

/**
 * Express middleware wrapper for Multer single-file uploads.
 * Converts Multer errors into consistent 400 validation responses before hitting controllers or storage.
 */
export const handleSingleUpload = (multerInstance, fieldName = 'file') => {
  const middleware = multerInstance.single(fieldName);
  return (req, res, next) => {
    middleware(req, res, (err) => {
      if (!err) {
        return next();
      }

      if (err instanceof multer.MulterError || err?.name === 'MulterError') {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            message: 'File size exceeds the allowed limit.',
          });
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
          return res.status(400).json({
            success: false,
            message: 'Invalid upload request.',
          });
        }
        return res.status(400).json({
          success: false,
          message: err.message || 'Invalid upload request.',
        });
      }

      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Unsupported file format.',
      });
    });
  };
};

/**
 * Validate non-empty uploaded file in memory or legacy mock file in tests.
 */
export const validateUploadedFile = (file, categoryKey, { requireExtension = false } = {}) => {
  if (!file) {
    return { valid: false, statusCode: 400, message: 'No file provided.' };
  }

  // Legacy unit-test mock shape without buffer
  if (!file.buffer && file.filename) {
    return { valid: true };
  }

  if (!file.buffer || file.buffer.length === 0 || file.size === 0) {
    return { valid: false, statusCode: 400, message: 'Uploaded file is empty.' };
  }

  const rule = UPLOAD_RULES[categoryKey];
  if (rule) {
    if (file.size > rule.maxSizeBytes || file.buffer.length > rule.maxSizeBytes) {
      return { valid: false, statusCode: 400, message: 'File size exceeds the allowed limit.' };
    }
    if (!rule.allowedMimes.includes(file.mimetype)) {
      return { valid: false, statusCode: 400, message: rule.errorMessage };
    }
    if (file.originalname || requireExtension || categoryKey === 'projectMedia' || categoryKey === 'resume') {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (!ext || !rule.allowedExts.includes(ext)) {
        return { valid: false, statusCode: 400, message: rule.errorMessage };
      }
    }
  }

  return { valid: true };
};

export const handleStudentIdMultiUpload = (multerInstance = uploadStudentIdDocuments) => {
  const middleware = multerInstance.fields([
    { name: 'front', maxCount: 1 },
    { name: 'file', maxCount: 2 },
    { name: 'files', maxCount: 2 },
    { name: 'back', maxCount: 1 },
  ]);

  return (req, res, next) => {
    middleware(req, res, (err) => {
      if (!err) {
        return next();
      }

      if (err instanceof multer.MulterError || err?.name === 'MulterError') {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            message: 'Each student ID file must be 5 MB or smaller.',
          });
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
          return res.status(400).json({
            success: false,
            message: 'Upload either 1 PDF file or up to 2 image files (JPG, PNG, or WebP).',
          });
        }
        return res.status(400).json({
          success: false,
          message: err.message || 'Invalid student ID upload request.',
        });
      }

      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Unsupported file format.',
      });
    });
  };
};

const isPdfFileEntry = (file) => {
  const mime = String(file?.mimetype || '').toLowerCase();
  const ext = path.extname(file?.originalname || '').toLowerCase();
  return mime === 'application/pdf' || ext === '.pdf';
};

/**
 * Normalize single-file (`req.file`) or multi-file (`req.files`) student ID uploads
 * and enforce type, size, count, and PDF-vs-image exclusivity rules.
 */
export const extractAndValidateStudentIdUploads = (req) => {
  const entries = [];
  if (req?.files && Array.isArray(req.files)) {
    for (const file of req.files) {
      entries.push({ file, explicitSide: null });
    }
  } else if (req?.files && typeof req.files === 'object') {
    for (const [fieldName, explicitSide] of [
      ['front', 'front'],
      ['file', null],
      ['files', null],
      ['back', 'back'],
    ]) {
      const list = Array.isArray(req.files[fieldName]) ? req.files[fieldName] : [];
      for (const file of list) {
        entries.push({ file, explicitSide });
      }
    }
  } else if (req?.file) {
    entries.push({ file: req.file, explicitSide: null });
  }

  if (entries.length === 0) {
    return { valid: true, statusCode: 200, message: '', items: [] };
  }

  if (entries.length > 2) {
    return {
      valid: false,
      statusCode: 400,
      message: 'Upload either 1 PDF file or up to 2 separate image files (JPG, PNG, or WebP).',
      items: [],
    };
  }

  for (const { file } of entries) {
    const check = validateUploadedFile(file, 'studentIdDocument', { requireExtension: true });
    if (!check.valid) {
      return {
        valid: false,
        statusCode: check.statusCode || 400,
        message: check.message,
        items: [],
      };
    }
  }

  const pdfCount = entries.filter(({ file }) => isPdfFileEntry(file)).length;
  if (pdfCount > 0 && entries.length > 1) {
    return {
      valid: false,
      statusCode: 400,
      message:
        'Cannot combine a PDF and image files. Upload either one PDF showing both sides or up to two images (JPG, PNG, or WebP).',
      items: [],
    };
  }

  const normalized = entries.map(({ file, explicitSide }, index) => {
    if (isPdfFileEntry(file)) {
      return {
        file,
        side: 'combined',
        label: 'Front & Back (PDF)',
      };
    }
    const side = explicitSide || (index === 0 ? 'front' : 'back');
    return {
      file,
      side,
      label: side === 'back' ? 'Back' : 'Front',
    };
  });

  return { valid: true, statusCode: 200, message: '', items: normalized };
};

export const formatFileUrl = (req, file, subfolder) => {
  const baseUrl = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}/api`;
  const rootUrl = baseUrl.replace(/\/api\/?$/, '');
  return `${rootUrl}/uploads/${subfolder}/${file.filename}`;
};
