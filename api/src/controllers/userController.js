import { sanitizeDirectoryUser, userService } from '../services/userService.js';
import { ensureCollegeInDatabase, listCollegesSorted, normalizeCollegeName } from '../services/collegeService.js';
import User from '../models/User.js';
import VerificationRequest from '../models/VerificationRequest.js';

export const userController = {
  // Search and list students/candidates for People directory
  getUsers: async (req, res, next) => {
    try {
      const {
        search = '',
        role = 'student',
        roleTag,
        college,
        skill,
        page = 1,
        limit = 20,
      } = req.query;

      const result = await userService.searchUsers({
        search,
        role,
        roleTag,
        college,
        skill,
        page: Number(page),
        limit: Number(limit),
      });

      res.json({
        success: true,
        data: result.users.map(sanitizeDirectoryUser),
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  },

  getColleges: async (_req, res, next) => {
    try {
      const colleges = await listCollegesSorted();
      return res.json({ success: true, data: colleges });
    } catch (error) {
      next(error);
    }
  },

  addCollege: async (req, res, next) => {
    try {
      const cleanName = normalizeCollegeName(req.body?.name);
      if (!cleanName || cleanName.length < 2 || cleanName.length > 160) {
        return res.status(400).json({ success: false, message: 'Enter a valid college name.' });
      }
      const shortName = String(req.body?.shortName || '').trim().toUpperCase().slice(0, 20);
      await ensureCollegeInDatabase(cleanName, shortName);
      const colleges = await listCollegesSorted();
      return res.status(201).json({ success: true, data: colleges });
    } catch (error) {
      next(error);
    }
  },

  // College directory access is limited to institution accounts explicitly
  // verified by an administrator; student affiliation is matched by institution.
  getCollegeStudents: async (req, res, next) => {
    try {
      if (req.user?.role !== 'college') {
        return res.status(403).json({ success: false, message: 'A verified college account is required.' });
      }
      const collegeAccount = await User.findOne({ _id: req.user.id, role: 'college', isVerified: true })
        .select('college collegeProfile.collegeName')
        .lean();
      const institution = String(collegeAccount?.collegeProfile?.collegeName || collegeAccount?.college || '').trim();
      if (!institution) {
        return res.status(403).json({ success: false, message: 'A verified institution name is required.' });
      }
      const escaped = institution.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const institutionPattern = { $regex: `^${escaped}$`, $options: 'i' };
      const verifiedStudentIds = await VerificationRequest.distinct('user', {
        role: 'student',
        type: 'College ID Document',
        status: 'approved',
        institution: institutionPattern,
      });
      const students = verifiedStudentIds.length
        ? await User.find({ _id: { $in: verifiedStudentIds }, role: 'student', college: institutionPattern })
        .select('name email role roleTag headline bio location profileIcon college course branch graduationYear experienceLevel skills primarySkills interests projects certifications achievements metrics reputationScore topPercentile completionPercentage portfolioUrl githubUrl linkedinUrl openToWorkMessage collegeIdVerified')
        .sort({ name: 1 })
        .limit(500)
        .lean()
        : [];
      return res.json({
        success: true,
        data: students.map((student) => ({
          ...sanitizeDirectoryUser(student),
          email: student.email,
          collegeIdVerified: Boolean(student.collegeIdVerified),
        })),
      });
    } catch (error) {
      next(error);
    }
  },

  // Get public company profile by handle (@xyphx, xyphx, name slug, or ObjectId)
  getCompanyByHandle: async (req, res, next) => {
    try {
      const { handle } = req.params;
      const profile = await userService.getCompanyProfileByHandle(handle);
      return res.json({ success: true, data: profile });
    } catch (error) {
      next(error);
    }
  },

  // Get specific user public profile by ID
  getUserById: async (req, res, next) => {
    try {
      const { id } = req.params;
      const profile = await userService.getUserById(id);
      return res.json({ success: true, data: profile });
    } catch (error) {
      next(error);
    }
  },

  // Update authenticated user's profile
  updateProfile: async (req, res, next) => {
    try {
      const updatedUser = await userService.updateProfile(req.user.id, req.body, {
        actorRole: req.user?.role,
      });
      res.json({
        success: true,
        message: 'Profile updated successfully',
        data: { ...updatedUser, role:req.user.role, activeRole:req.user.role },
      });
    } catch (error) {
      next(error);
    }
  },

  // Update user preferences & security settings
  updateSettings: async (req, res, next) => {
    try {
      const updatedUser = await userService.updateSettings(req.user.id, req.body, {
        actorRole: req.user?.role,
      });
      res.json({
        success: true,
        message: 'Settings saved successfully',
        data: { ...updatedUser, role:req.user.role, activeRole:req.user.role },
      });
    } catch (error) {
      next(error);
    }
  },
};
