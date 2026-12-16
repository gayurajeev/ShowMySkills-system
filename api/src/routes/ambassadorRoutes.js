import { Router } from 'express';
import { ambassadorController } from '../controllers/ambassadorController.js';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { authRateLimiter } from '../middleware/security.js';

const router = Router();

const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Forbidden: Admin access required.' });
  }
  return next();
};

router.post('/send-company-otp', authRateLimiter, ambassadorController.sendCompanyOtp);
router.post('/verify-company-otp', authRateLimiter, ambassadorController.verifyCompanyOtp);
router.post('/request', authRateLimiter, ambassadorController.submitRequest);
router.get('/me', authMiddleware, ambassadorController.getMyStatus);

router.get('/requests', authMiddleware, requireAdmin, ambassadorController.listRequests);
router.patch('/requests/:id/review', authMiddleware, requireAdmin, ambassadorController.reviewRequest);

export default router;
