import { Router } from 'express';
import { uploadController } from '../controllers/uploadController.js';
import { authMiddleware } from '../middleware/authMiddleware.js';
import {
  uploadAvatar,
  uploadResume,
  uploadCertificate,
  uploadCompanyLogo,
  uploadCompanyBackground,
  uploadChatAttachment,
  uploadInternshipPoster,
  handleSingleUpload,
} from '../services/uploadService.js';
import { submissionRateLimiter } from '../middleware/security.js';

const resumeUploadMiddleware = (req, res, next) => {
  uploadResume.single('file')(req, res, (error) => {
    if (!error) return next();

    if (error.code?.startsWith('LIMIT_')) {
      error.statusCode = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    } else if (error.message?.startsWith('Invalid document format.')) {
      error.statusCode = 400;
    }

    next(error);
  });
};

const avatarUploadMiddleware = (req, res, next) => {
  uploadAvatar.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error.code?.startsWith('LIMIT_')) error.statusCode = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    else if (error.message?.startsWith('Invalid file format.')) error.statusCode = 400;
    next(error);
  });
};

const router = Router();

const requireRoles = (...allowedRoles) => (req, res, next) => {
  const role = String(req.user?.role || '').trim().toLowerCase();
  if (!role || !allowedRoles.includes(role)) {
    return res.status(403).json({
      success: false,
      message: `Forbidden: This upload action is restricted to ${allowedRoles.join(' or ')} accounts.`,
    });
  }
  return next();
};

router.use(authMiddleware);
router.use(submissionRateLimiter);

/**
 * @openapi
 * /api/upload/avatar:
 *   post:
 *     summary: Upload profile photo avatar (JPEG, PNG, WebP)
 *     description: Uploads a user avatar image to XyphX centralized storage and updates profileIcon and profileIconFileId for the authenticated user.
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Image file (JPEG, PNG, WebP up to 5MB)
 *     responses:
 *       201:
 *         description: Avatar uploaded successfully
 *       400:
 *         description: No file attached, oversized file, or invalid file format
 *   delete:
 *     summary: Delete authenticated user's profile avatar
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     responses:
 *       200:
 *         description: Avatar deleted successfully
 *       404:
 *         description: No avatar found to delete
 */
router.post('/avatar', handleSingleUpload(uploadAvatar), uploadController.handleAvatarUpload);
router.delete('/avatar', uploadController.handleDeleteAvatar);

const handleResumeUploadMiddleware = (req, res, next) => {
  uploadResume.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'Resume file size must be 5 MB or smaller.',
      });
    }
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Invalid resume file upload.',
    });
  });
};

/**
 * @openapi
 * /api/upload/resume:
 *   post:
 *     summary: Upload student resume (PDF only, up to 5MB)
 *     description: Uploads a PDF resume document to XyphX centralized storage and binds resumeUrl and resumeFileId to the candidate profile (or applicationResumes when scope=application).
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Resume document (PDF only, up to 5 MB)
 *     responses:
 *       201:
 *         description: Resume uploaded successfully
 *       400:
 *         description: No file attached, unsupported format, or file exceeds 5MB
 *   delete:
 *     summary: Delete authenticated user's resume
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     responses:
 *       200:
 *         description: Resume deleted successfully
 *       404:
 *         description: No resume found to delete
 */
router.post(
  '/resume',
  requireRoles('student', 'admin'),
  handleResumeUploadMiddleware,
  uploadController.handleResumeUpload
);
router.get('/resume/download', requireRoles('student','company'), uploadController.downloadResume);
router.delete('/resume', requireRoles('student', 'admin'), uploadController.handleDeleteResume);

/**
 * @openapi
 * /api/upload/certificate:
 *   post:
 *     summary: Upload skill or course certificate proof (PDF, Images up to 5MB)
 *     description: Uploads certification proof files to XyphX centralized storage.
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Certificate document (PDF, JPEG, PNG, WebP up to 5MB)
 *     responses:
 *       201:
 *         description: Certificate uploaded successfully
 */
router.post('/certificate', handleSingleUpload(uploadCertificate), uploadController.handleCertificateUpload);

/**
 * @openapi
 * /api/upload/logo:
 *   post:
 *     summary: Upload company logo
 *     description: Uploads brand logo image to XyphX centralized storage and updates companyProfile.logo and companyProfile.logoFileId.
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Company logo image (PNG, JPG, SVG, WebP up to 5MB)
 *     responses:
 *       201:
 *         description: Logo uploaded successfully
 *   delete:
 *     summary: Delete company logo
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     responses:
 *       200:
 *         description: Company logo deleted successfully
 *       404:
 *         description: No company logo found to delete
 */
router.post(
  '/logo',
  requireRoles('company', 'admin'),
  handleSingleUpload(uploadCompanyLogo),
  uploadController.handleLogoUpload
);
router.delete('/logo', requireRoles('company', 'admin'), uploadController.handleDeleteLogo);

/**
 * @openapi
 * /api/upload/company-background:
 *   post:
 *     summary: Upload company profile background image
 *     description: Uploads company background/banner image to XyphX centralized storage and updates companyProfile.backgroundImage and companyProfile.backgroundImageFileId.
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Background image (JPEG, PNG, WebP up to 8MB)
 *     responses:
 *       201:
 *         description: Company background image uploaded successfully
 *   delete:
 *     summary: Delete company profile background image
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     responses:
 *       200:
 *         description: Company background image deleted successfully
 *       404:
 *         description: No company background image found to delete
 */
router.post(
  '/company-background',
  requireRoles('company', 'admin'),
  handleSingleUpload(uploadCompanyBackground),
  uploadController.handleCompanyBackgroundUpload
);
router.delete(
  '/company-background',
  requireRoles('company', 'admin'),
  uploadController.handleDeleteCompanyBackground
);

/**
 * @openapi
 * /api/upload/attachment:
 *   post:
 *     summary: Upload direct message chat attachment
 *     description: Uploads document or image attachment to XyphX centralized storage for peer/recruiter messaging.
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Chat attachment file (PDF, JPEG, PNG, WebP up to 10MB)
 *     responses:
 *       201:
 *         description: Attachment uploaded successfully
 */
router.post('/attachment', handleSingleUpload(uploadChatAttachment), uploadController.handleAttachmentUpload);

/**
 * @openapi
 * /api/upload/internship-poster:
 *   post:
 *     summary: Upload internship poster image
 *     description: Uploads internship poster image to XyphX centralized storage. Optionally attaches and replaces the poster on an existing internship when internshipId is provided.
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 */
router.post(
  '/internship-poster',
  requireRoles('company', 'admin'),
  handleSingleUpload(uploadInternshipPoster),
  uploadController.handleInternshipPosterUpload
);
router.delete(
  '/internship-poster/:internshipId',
  requireRoles('company', 'admin'),
  uploadController.handleDeleteInternshipPoster
);

/**
 * @openapi
 * /api/upload/files/{fileId}:
 *   delete:
 *     summary: Delete an uploaded file by its XyphX storage fileId
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - File Uploads
 */
router.delete('/files/:fileId', uploadController.handleDeleteFileById);

export default router;
