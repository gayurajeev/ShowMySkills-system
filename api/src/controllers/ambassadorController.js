import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { OtpVerification } from '../models/OtpVerification.js';
import CampusAmbassadorRequest from '../models/CampusAmbassadorRequest.js';
import { emailService } from '../services/emailService.js';
import { resolveJwtSecret } from '../middleware/authMiddleware.js';

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;
const RESEND_WINDOW_MS = 15 * 60 * 1000;
const MAX_RESENDS = 5;
const MAX_VERIFY_ATTEMPTS = 5;

const generateOtp = () => crypto.randomInt(100000, 1000000).toString();
const hashOtp = (otp) => crypto.createHash('sha256').update(String(otp)).digest('hex');

function getOptionalUserFromHeader(req) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  try {
    const decoded = jwt.verify(auth.slice(7).trim(), resolveJwtSecret(), { algorithms: ['HS256'] });
    return decoded?.sub ? { id: decoded.sub, role: decoded.role, email: decoded.email } : null;
  } catch {
    return null;
  }
}

export const ambassadorController = {
  sendCompanyOtp: async (req, res, next) => {
    try {
      const normalizedEmail = String(req.body?.companyEmail || '').trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        return res.status(400).json({ success: false, message: 'A valid company email address is required.' });
      }

      const existing = await OtpVerification.findOne({
        target: normalizedEmail,
        type: 'ambassador_company_email',
      });
      const now = new Date();

      if (existing) {
        const elapsed = now.getTime() - existing.lastSentAt.getTime();
        if (elapsed < COOLDOWN_MS) {
          const remaining = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
          return res.status(429).json({
            success: false,
            message: `Please wait ${remaining} seconds before requesting a new code.`,
          });
        }
        const withinWindow = now.getTime() - existing.updatedAt.getTime() < RESEND_WINDOW_MS;
        if (withinWindow && existing.resendCount >= MAX_RESENDS) {
          return res.status(429).json({
            success: false,
            message: 'Maximum resend attempts reached. Please try again after 15 minutes.',
          });
        }
      }

      const plainOtp = generateOtp();
      const otpHash = hashOtp(plainOtp);
      const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS);

      if (existing) {
        const withinWindow = now.getTime() - existing.updatedAt.getTime() < RESEND_WINDOW_MS;
        existing.otpHash = otpHash;
        existing.expiresAt = expiresAt;
        existing.attempts = 0;
        existing.verified = false;
        existing.verifiedAt = null;
        existing.lastSentAt = now;
        existing.resendCount = withinWindow ? existing.resendCount + 1 : 1;
        await existing.save();
      } else {
        await OtpVerification.create({
          target: normalizedEmail,
          type: 'ambassador_company_email',
          otpHash,
          expiresAt,
          lastSentAt: now,
          resendCount: 1,
        });
      }

      await emailService.sendVerificationOtp(normalizedEmail, plainOtp);

      return res.json({
        success: true,
        message: 'Verification code sent to your company email address.',
        ...(process.env.NODE_ENV !== 'production' ? { devOtp: plainOtp } : {}),
      });
    } catch (error) {
      next(error);
    }
  },

  verifyCompanyOtp: async (req, res, next) => {
    try {
      const normalizedEmail = String(req.body?.companyEmail || '').trim().toLowerCase();
      const otp = String(req.body?.otp || '').trim();
      if (!normalizedEmail || !otp) {
        return res.status(400).json({ success: false, message: 'Company email and 6-digit OTP are required.' });
      }

      const record = await OtpVerification.findOne({
        target: normalizedEmail,
        type: 'ambassador_company_email',
      });
      if (!record) {
        return res.status(400).json({ success: false, message: 'No verification code found. Please request a new code.' });
      }
      if (record.expiresAt.getTime() < Date.now()) {
        return res.status(400).json({ success: false, message: 'Verification code has expired. Please request a new code.' });
      }
      if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
        return res.status(429).json({ success: false, message: 'Too many failed attempts. Please request a new code.' });
      }

      if (hashOtp(otp) !== record.otpHash) {
        record.attempts += 1;
        await record.save();
        return res.status(400).json({ success: false, message: 'Invalid verification code.' });
      }

      record.verified = true;
      record.verifiedAt = new Date();
      await record.save();

      return res.json({
        success: true,
        verified: true,
        companyEmail: normalizedEmail,
        message: 'Company email verified successfully.',
      });
    } catch (error) {
      next(error);
    }
  },

  submitRequest: async (req, res, next) => {
    try {
      const { studentEmail, password, companyName, companyEmail, reason = '' } = req.body || {};
      const normalizedCompanyName = String(companyName || '').trim();
      const normalizedCompanyEmail = String(companyEmail || '').trim().toLowerCase();

      if (!normalizedCompanyName || !normalizedCompanyEmail || !normalizedCompanyEmail.includes('@')) {
        return res.status(400).json({
          success: false,
          message: 'Company name and a valid company email address are required.',
        });
      }

      // Verify company email OTP was completed
      const companyOtpRecord = await OtpVerification.findOne({
        target: normalizedCompanyEmail,
        type: 'ambassador_company_email',
        verified: true,
      });
      if (!companyOtpRecord) {
        return res.status(400).json({
          success: false,
          message: 'Please verify your company email ID with OTP before submitting.',
        });
      }

      // Resolve student account (either from Bearer token or studentEmail + password)
      const tokenUser = getOptionalUserFromHeader(req);
      let student = null;
      if (tokenUser?.id) {
        student = await User.findById(tokenUser.id).select('+password');
      } else {
        const normalizedStudentEmail = String(studentEmail || '').trim().toLowerCase();
        if (!normalizedStudentEmail || !password) {
          return res.status(400).json({
            success: false,
            message: 'Student email and password are required to request Campus Ambassador access.',
          });
        }
        student = await User.findOne({ email: normalizedStudentEmail }).select('+password');
        if (!student || !student.password || !(await bcrypt.compare(password, student.password))) {
          return res.status(401).json({
            success: false,
            message: 'Invalid student email or password.',
          });
        }
      }

      if (!student || student.role !== 'student') {
        return res.status(403).json({
          success: false,
          message: 'You must be registered as a student before requesting Campus Ambassador access.',
        });
      }

      if (student.emailVerified === false) {
        return res.status(403).json({
          success: false,
          message: 'Please verify your student email address before requesting Campus Ambassador access.',
        });
      }

      if (student.ambassadorStatus === 'approved' || student.roleTag === 'Ambassador') {
        return res.status(409).json({
          success: false,
          message: 'Your account is already approved as a Campus Ambassador.',
        });
      }

      const existingPending = await CampusAmbassadorRequest.findOne({
        user: student._id,
        status: 'pending',
      });
      if (existingPending) {
        return res.status(409).json({
          success: false,
          message: 'You already have a pending Campus Ambassador request awaiting admin verification.',
        });
      }

      const requestDoc = await CampusAmbassadorRequest.create({
        user: student._id,
        companyName: normalizedCompanyName,
        companyEmail: normalizedCompanyEmail,
        companyEmailVerified: true,
        reason: String(reason || '').trim().slice(0, 1000),
        status: 'pending',
      });

      student.ambassadorStatus = 'pending';
      student.ambassadorCompanyName = normalizedCompanyName;
      student.ambassadorCompanyEmail = normalizedCompanyEmail;
      student.ambassadorCompanyEmailVerified = true;
      await student.save();

      return res.status(201).json({
        success: true,
        message: 'Campus Ambassador request submitted. An admin will verify your request shortly.',
        data: requestDoc,
      });
    } catch (error) {
      next(error);
    }
  },

  getMyStatus: async (req, res, next) => {
    try {
      const user = await User.findById(req.user.id)
        .select('role roleTag ambassadorStatus ambassadorCompanyName ambassadorCompanyEmail ambassadorCompanyEmailVerified')
        .lean();
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      const latestRequest = await CampusAmbassadorRequest.findOne({ user: req.user.id })
        .sort({ createdAt: -1 })
        .lean();

      return res.json({
        success: true,
        data: {
          ...user,
          isAmbassador: user.role === 'student' && (user.ambassadorStatus === 'approved' || user.roleTag === 'Ambassador'),
          latestRequest,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  listRequests: async (req, res, next) => {
    try {
      const { status } = req.query;
      const filter = {};
      if (status && ['pending', 'approved', 'rejected'].includes(String(status))) {
        filter.status = String(status);
      }

      const requests = await CampusAmbassadorRequest.find(filter)
        .populate('user', 'name email college branch profileIcon roleTag ambassadorStatus')
        .sort({ createdAt: -1 })
        .lean();

      return res.json({ success: true, data: requests });
    } catch (error) {
      next(error);
    }
  },

  reviewRequest: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status, reviewNote = '' } = req.body || {};
      if (!['approved', 'rejected'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Status must be approved or rejected.' });
      }

      const requestDoc = await CampusAmbassadorRequest.findById(id);
      if (!requestDoc) {
        return res.status(404).json({ success: false, message: 'Campus Ambassador request not found.' });
      }

      requestDoc.status = status;
      requestDoc.reviewedBy = req.user.id;
      requestDoc.reviewedAt = new Date();
      requestDoc.reviewNote = String(reviewNote || '').trim().slice(0, 500);
      await requestDoc.save();

      if (status === 'approved') {
        await User.updateOne(
          { _id: requestDoc.user },
          {
            $set: {
              ambassadorStatus: 'approved',
              roleTag: 'Ambassador',
              ambassadorCompanyName: requestDoc.companyName,
              ambassadorCompanyEmail: requestDoc.companyEmail,
              ambassadorCompanyEmailVerified: requestDoc.companyEmailVerified,
            },
          }
        );
      } else {
        await User.updateOne(
          { _id: requestDoc.user },
          {
            $set: {
              ambassadorStatus: 'rejected',
              roleTag: 'Student',
            },
          }
        );
      }

      return res.json({
        success: true,
        message: `Campus Ambassador request ${status}.`,
        data: requestDoc,
      });
    } catch (error) {
      next(error);
    }
  },
};
