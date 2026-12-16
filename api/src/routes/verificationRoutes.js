import { Router } from 'express';
import { verificationController } from '../controllers/verificationController.js';
import { authMiddleware, requireActiveRole } from '../middleware/authMiddleware.js';
import { submissionRateLimiter } from '../middleware/security.js';
import {
  handleStudentIdMultiUpload,
  uploadStudentIdDocuments,
} from '../services/uploadService.js';

const router = Router();

router.use(authMiddleware);

const optionalStudentIdUpload = (req, res, next) => {
  if (req.is('multipart/form-data')) {
    return handleStudentIdMultiUpload(uploadStudentIdDocuments)(req, res, next);
  }
  return next();
};

/**
 * @openapi
 * /api/verifications/submit:
 *   post:
 *     summary: Submit ID document or credentials for verification audit
 *     description: Submit student university enrollment verification or company credentials for admin review and badge issuance.
 *     security:
 *       - bearerAuth: []
 *     tags:
 *       - Verification
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               type:
 *                 type: string
 *                 example: 'College ID Document'
 *               institution:
 *                 type: string
 *                 example: 'National Institute of Technology'
 *               department:
 *                 type: string
 *                 example: 'Computer Science & Engineering'
 *               docName:
 *                 type: string
 *                 example: 'College_ID_Card.pdf'
 *               docUrl:
 *                 type: string
 *                 example: 'http://localhost:5000/uploads/college-ids/student-id.pdf'
 *               notes:
 *                 type: string
 *                 example: 'Uploaded official college student ID card.'
 *     responses:
 *       201:
 *         description: Verification request submitted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string, example: 'Verification request submitted for admin review.' }
 *                 data: { $ref: '#/components/schemas/VerificationRequest' }
 *       401:
 *         description: Unauthorized - Bearer token required
 */
router.post('/submit', requireActiveRole('student','company'), submissionRateLimiter, optionalStudentIdUpload, verificationController.submit);
router.get('/my-status', requireActiveRole('student','company'), verificationController.getMyStatus);
router.get('/:id/document', verificationController.getDocument);
router.delete('/:id', requireActiveRole('admin'), verificationController.permanentDelete);

export default router;
