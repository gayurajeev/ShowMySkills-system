import { userService } from '../services/userService.js';
import { Audit } from '../models/RoleApplication.js';
import { User } from '../models/User.js';
import { issueTwoFactorChallenge, verifyTwoFactorChallenge } from '../services/twoFactorService.js';

export const authController = {
  login: async (req, res, next) => {
    try {
      const { email, password, role, challengeId, code } = req.body;
      const user = await userService.authenticate(email, password, role, { challengeId, code });
      res.json({ success: true, data: user });
    } catch (error) {
      if (error.code === 'INVALID_ACTIVE_ROLE' && ['admin','ambassador'].includes(req.body.role)) {
        await Audit.create({action:'login.denied',targetRole:req.body.role,requestId:req.id})
          .catch(() => console.error('Unable to audit denied login'));
      }
      next(error);
    }
  },

  googleAuth: async (req, res, next) => {
    try {
      const { idToken, role, challengeId, code } = req.body || {};
      const user = await userService.authenticateWithGoogle({ idToken, role, challengeId, code });
      res.json({ success: true, data: user });
    } catch (error) {
      next(error);
    }
  },

  getTwoFactor: async (req, res, next) => {
    try {
      const user = await User.findById(req.user.id).select('twoFactorEnabled +twoFactorConfirmedAt');
      if (!user) return res.status(404).json({ success: false, message: 'Account not found.' });
      return res.json({ success: true, data: {
        twoFactorEnabled: Boolean(user.twoFactorEnabled && user.twoFactorConfirmedAt),
      } });
    } catch (error) {
      next(error);
    }
  },

  updateTwoFactor: async (req, res, next) => {
    try {
      const { enabled, challengeId, code } = req.body;
      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ success: false, message: 'Choose whether to enable verification.' });
      }
      const user = await User.findById(req.user.id).select('email emailVerified authVersion twoFactorEnabled +twoFactorConfirmedAt');
      if (!user?.emailVerified) {
        return res.status(403).json({ success: false, message: 'Verify your account email first.' });
      }
      const purpose = enabled ? 'enable' : 'disable';
      if (!challengeId) {
        return res.json({ success: true, data: await issueTwoFactorChallenge(user, purpose) });
      }
      await verifyTwoFactorChallenge(user, purpose, challengeId, code);
      await User.updateOne({ _id: user._id }, {
        $set: { twoFactorEnabled: enabled, twoFactorConfirmedAt: enabled ? new Date() : null },
      });
      return res.json({ success: true, data: { twoFactorEnabled: enabled } });
    } catch (error) {
      next(error);
    }
  },

  sendOtp: async (req, res, next) => {
    try {
      const { email } = req.body;
      const result = await userService.sendSignupOtp(email);
      res.json(result);
    } catch (error) {
      next(error);
    }
  },

  verifyOtp: async (req, res, next) => {
    try {
      const { email, otp } = req.body;
      const result = await userService.verifySignupOtp(email, otp);
      res.json(result);
    } catch (error) {
      next(error);
    }
  },

  register: async (req, res, next) => {
    try {
      const newUser = await userService.createUser({
        ...req.body,
        collegeIdDocument: null,
        collegeIdFile: req.file || null,
      });
      res.status(201).json({ success: true, data: newUser });
    } catch (error) {
      if (error.code === 11000 || error.statusCode === 409) {
        if (req.body.verificationToken) {
          return res.status(409).json({ success:false, message:'Please log in or reset your password.' });
        }
        return res.status(201).json({ success:true, data:{ signInRequired:true } });
      }
      next(error);
    }
  },

  verifyEmail: async (req, res, next) => {
    try {
      const { email, otp, token } = req.body;
      const result = token
        ? await userService.verifyEmailLink(email, token)
        : await userService.verifyEmailOtp(email, otp);
      res.json({
        success: true,
        message: 'Email verified successfully',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  },

  verifyEmailLink: async (req, res, next) => {
    try {
      const email = req.body?.email || req.query?.email;
      const token = req.body?.token || req.query?.token;
      const result = await userService.verifyEmailLink(email, token);
      res.json(result);
    } catch (error) {
      next(error);
    }
  },

  forgotPassword: async (req, res, next) => {
    try {
      const { email } = req.body;
      const result = await userService.sendPasswordResetOtp(email);
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  verifyResetOtp: async (req, res, next) => {
    try {
      const { email, otp } = req.body;
      const result = await userService.verifyPasswordResetOtp(email, otp);
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  resetPassword: async (req, res, next) => {
    try {
      const { email, otp, token, newPassword } = req.body;
      const result = await userService.resetPassword(email, otp, newPassword, token);
      res.json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  },

  requestAccountDeletionOtp: async (req, res, next) => {
    try {
      const result = await userService.requestAccountDeletionOtp(req.user.id);
      res.json(result);
    } catch (error) {
      next(error);
    }
  },

  confirmAccountDeletion: async (req, res, next) => {
    try {
      const { otp } = req.body;
      const result = await userService.confirmAccountDeletion(req.user.id, otp);
      res.json(result);
    } catch (error) {
      next(error);
    }
  },

  getMe: async (req, res, next) => {
    try {
      const user = await userService.getCurrentUserById(req.user.id);
      res.json({ success: true, data: { ...user, role: req.user.role, activeRole: req.user.role } });
    } catch (error) {
      next(error);
    }
  },

  updateMe: async (req, res, next) => {
    try {
      const updatedUser = await userService.updateProfile(req.user.id, req.body, {
        actorRole: req.user?.role,
      });
      res.json({
        success: true,
        message: 'Profile updated successfully',
        data: { ...updatedUser, role: req.user.role, activeRole: req.user.role },
      });
    } catch (error) {
      next(error);
    }
  },

  refresh: async (req, res, next) => {
    try {
      const refreshToken =
        req.body?.refreshToken ||
        req.headers['x-refresh-token'] ||
        (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
          ? req.headers.authorization.slice(7)
          : null);

      const result = await userService.refreshAccessToken(refreshToken);
      res.json({
        success: true,
        message: 'Access token refreshed successfully',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  },

  logout: async (req, res, next) => {
    try {
      const refreshToken =
        req.body?.refreshToken || req.headers['x-refresh-token'];
      if (refreshToken) {
        await userService.revokeRefreshToken(refreshToken);
      }
      res.json({
        success: true,
        message: 'Logged out successfully',
      });
    } catch (error) {
      next(error);
    }
  },

  logoutAll: async (req, res, next) => {
    try {
      const currentRefreshToken =
        req.body?.currentRefreshToken || req.headers['x-refresh-token'] || null;
      const keepCurrent = Boolean(req.body?.keepCurrent && currentRefreshToken);
      const data = await userService.revokeAllSessions(req.user.id, {
        keepRefreshToken: keepCurrent ? currentRefreshToken : null,
      });
      res.json({
        success: true,
        message: keepCurrent
          ? 'All other active sessions have been signed out.'
          : 'All active sessions have been signed out.',
        data,
      });
    } catch (error) {
      next(error);
    }
  },
};
