import mongoose from 'mongoose';
import User from '../models/User.js';
import Bookmark from '../models/Bookmark.js';
import Internship from '../models/Internship.js';
import Application from '../models/Application.js';
import VerificationRequest from '../models/VerificationRequest.js';
import { RoleApplication, Audit } from '../models/RoleApplication.js';
import SupportTicket from '../models/SupportTicket.js';
import Notification from '../models/Notification.js';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import { OtpVerification } from '../models/OtpVerification.js';
import SkillSubmission from '../models/SkillSubmission.js';
import InternshipAction from '../models/InternshipAction.js';
import { storageService } from '../services/storageService.js';
import { parseGraduationYear } from '../utils/studentVerificationPolicy.js';
import { sanitizeVerificationRequest } from '../utils/verificationSerializer.js';
import { emailService } from '../services/emailService.js';
import { classifyRoleChange } from '../emails/roleNormalization.js';
import { listCollegesForAdmin, removeCollegeFromDatabase, renameCollegeInDatabase } from '../services/collegeService.js';
import { calculateProfileCompletion, getMissingStudentProfileFields } from '../utils/profileCompletion.js';

const ADMIN_USER_EXCLUDE_SELECT =
  '-password -refreshTokens -emailVerificationOtp -emailVerificationOtpExpires -passwordResetOtp -passwordResetOtpExpires -twoFactorCodeHash -twoFactorCodeExpires -twoFactorPendingCodeHash -twoFactorPendingCodeExpires';

const stripSensitiveUserFields = (doc) => {
  const obj = typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
  for (const key of [
    'password',
    'refreshTokens',
    'emailVerificationOtp',
    'emailVerificationOtpExpires',
    'passwordResetOtp',
    'passwordResetOtpExpires',
    'twoFactorCodeHash',
    'twoFactorCodeExpires',
    'twoFactorPendingCodeHash',
    'twoFactorPendingCodeExpires',
  ]) {
    delete obj[key];
  }
  obj.completionPercentage = calculateProfileCompletion(obj);
  obj.missingProfileFields =
    String(obj.role || 'student').toLowerCase() === 'student'
      ? getMissingStudentProfileFields(obj)
      : [];
  return obj;
};

const buildVerificationNotificationPayload = ({ status, message, confirmedGraduationYear }) => {
  const customMessage = typeof message === 'string' ? message.trim() : '';
  if (status === 'approved') {
    const desc =
      customMessage ||
      `Your student identity verification has been approved${confirmedGraduationYear ? ` (confirmed graduation year: ${confirmedGraduationYear})` : ''}. Full internship access is now unlocked.`;
    return {
      title: 'Identity Verification Approved',
      desc,
    };
  }
  if (status === 'on_hold') {
    return {
      title: 'Verification Placed On Hold',
      desc: customMessage || 'Your verification request was placed on hold for further review.',
    };
  }
  if (status === 'rejected') {
    return {
      title: 'Verification Changes Requested',
      desc:
        customMessage ||
        'Changes are requested before your verification can be approved. Please resubmit in Verification Centre.',
    };
  }
  return {
    title: 'Verification Update from Admin',
    desc: customMessage,
  };
};

const notifyStudentVerificationOutcomeEmail = async ({
  status,
  previousStatus,
  userRef,
  populatedUser,
  requestId,
  rejectionReason = '',
}) => {
  if (!userRef || status === previousStatus || !['approved', 'rejected'].includes(status)) {
    return;
  }
  const userId = userRef?._id ? userRef._id : userRef;
  let recipientName = populatedUser?.name || userRef?.name || '';
  let recipientEmail = populatedUser?.email || userRef?.email || '';

  if (
    (!recipientEmail || !recipientName) &&
    (mongoose.connection?.readyState === 1 || User.findById !== mongoose.Model.findById)
  ) {
    try {
      const studentDoc = await User.findById(userId).select('name email');
      recipientName = recipientName || studentDoc?.name || '';
      recipientEmail = recipientEmail || studentDoc?.email || '';
    } catch (lookupErr) {
      console.warn('Student lookup for verification email skipped:', lookupErr.message);
    }
  }

  if (!recipientEmail) return;

  const idempKey = `student-verification:${requestId}:${status}:${previousStatus || 'initial'}`;
  try {
    if (status === 'approved') {
      await emailService.sendStudentVerificationApproved({
        to: recipientEmail,
        studentName: recipientName,
        requestId,
        idempotencyKey: idempKey,
      });
    } else if (status === 'rejected') {
      await emailService.sendStudentVerificationRejected({
        to: recipientEmail,
        studentName: recipientName,
        rejectionReason: rejectionReason || '',
        requestId,
        idempotencyKey: idempKey,
      });
    }
  } catch (emailErr) {
    console.warn('Student verification outcome email skipped:', emailErr.message);
  }
};

export const adminController = {
  // Platform overview summary statistics
  getOverview: async (req, res, next) => {
    try {
      const currentYear = new Date().getFullYear();

      const [
        totalStudents,
        activeStudents,
        totalCompanies,
        totalColleges,
        totalInternships,
        activeInternships,
        totalApplications,
        pendingVerifications,
        pendingAdminApplications,
        openTickets,
        recentUsers,
      ] = await Promise.all([
        User.countDocuments({ role: 'student' }),
        // Active students: students whose recorded graduationYear indicates they are still studying (>= currentYear).
        // If graduationYear is missing (null, undefined, 0), do not infer.
        User.countDocuments({
          role: 'student',
          graduationYear: { $gte: currentYear },
        }),
        User.countDocuments({ role: 'company' }),
        User.countDocuments({ role: 'college' }),
        Internship.countDocuments(),
        // Open internships: listings currently active and accepting applications
        Internship.countDocuments({ status: 'active' }),
        Application.countDocuments(),
        VerificationRequest.countDocuments({ status: 'pending' }),
        RoleApplication.countDocuments({ requestedRole:'admin', status: 'pending' }),
        SupportTicket.countDocuments({
          status: { $in: ['new', 'viewed', 'in_progress', 'waiting_user', 'reopened', 'open'] },
        }),
        User.find({ role: 'student' })
          .select('name email college branch roleTag graduationYear reputationScore profileIcon createdAt')
          .sort({ createdAt: -1 })
          .limit(6),
      ]);

      const metrics = {
        totalStudents,
        activeStudents,
        totalCompanies,
        companies: totalCompanies,
        totalColleges,
        totalInternships,
        activeInternships,
        openInternships: activeInternships,
        totalApplications,
        applications: totalApplications,
        pendingVerifications,
        pendingAdminApplications,
        openTickets,
      };

      res.json({
        success: true,
        data: {
          metrics,
          ...metrics,
          recentUsers,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // List users with search, role filter (all, student, company, admin), roleTag filter, pass-out year filter, status filter, and pagination
  getUsers: async (req, res, next) => {
    try {
      const {
        search,
        roleTag,
        role,
        graduationYear,
        status,
        page = 1,
        limit = 20,
      } = req.query;

      const filter = {};

      // 1. Role filter: when 'all', empty, or omitted, do not restrict role.
      // Colleges are not a selectable directory category; college accounts remain visible in All Users.
      if (role && role.toLowerCase() !== 'all') {
        const normalizedRole = role.toLowerCase().trim();
        const validRoles = ['student', 'company', 'admin', 'ambassador'];
        if (normalizedRole === 'multiple') filter['roles.1'] = { $exists:true };
        if (validRoles.includes(normalizedRole)) {
          filter.roles = normalizedRole;
        }
      }

      // 2. Student community tag filter
      if (roleTag && String(roleTag).toLowerCase() !== 'all') {
        const normalizedTag = String(roleTag).trim().toLowerCase();
        if (normalizedTag === 'student') {
          filter.roleTag = {
            $in: ['Student', null],
          };
        } else if (normalizedTag === 'contributor') {
          filter.roleTag = 'Contributor';
        } else if (normalizedTag === 'promoter') {
          filter.roleTag = 'Promoter';
        } else if (normalizedTag === 'ambassador') {
          filter.roleTag = 'Ambassador';
        } else if (normalizedTag === 'maintainer') {
          filter.roleTag = 'Maintainer';
        } else if (normalizedTag === 'admin') {
          filter.roleTag = 'Admin';
        }
      }

      // 3. Pass-out / graduation year filter. Uses the stored User.graduationYear
      // field, which is included in the safe admin-only directory projection below.
      if (graduationYear && String(graduationYear).toLowerCase() !== 'all') {
        if (
          graduationYear === 'missing' ||
          graduationYear === 'none' ||
          graduationYear === 'unspecified'
        ) {
          filter.graduationYear = { $in: [null, undefined, 0] };
        } else {
          const yearNum = parseInt(graduationYear, 10);
          if (!isNaN(yearNum)) {
            filter.graduationYear = yearNum;
          }
        }
      }

      // 4. Status filter (verified / unverified)
      let statusConditions = null;
      if (status && status !== 'All' && status !== 'all') {
        const normalizedStatus = status.toLowerCase().trim();
        if (normalizedStatus === 'verified') {
          statusConditions = [
            { emailVerified: true },
            { collegeIdVerified: true },
            { 'companyProfile.isVerified': true },
          ];
        } else if (normalizedStatus === 'unverified') {
          filter.emailVerified = false;
        }
      }

      // 5. Multi-field search
      let searchConditions = null;
      if (search && search.trim()) {
        const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped, 'i');
        searchConditions = [
          { name: regex },
          { email: regex },
          { phone: regex },
          { college: regex },
          { course: regex },
          { branch: regex },
          { 'companyProfile.companyName': regex },
          { 'companyProfile.industryType': regex },
          { 'collegeProfile.collegeName': regex },
          { headline: regex },
        ];
      }

      // Combine conditions cleanly
      if (statusConditions && searchConditions) {
        filter.$and = [
          { $or: statusConditions },
          { $or: searchConditions },
        ];
      } else if (statusConditions) {
        filter.$or = statusConditions;
      } else if (searchConditions) {
        filter.$or = searchConditions;
      }

      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
      const skip = (pageNum - 1) * limitNum;

      // Safe projection: strictly exclude passwords, tokens, reset OTPs, and refresh token secrets
      const [users, total] = await Promise.all([
        User.find(filter)
          .select('-password -refreshTokens -emailVerificationOtp -emailVerificationOtpExpires -passwordResetOtp -passwordResetOtpExpires')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limitNum),
        User.countDocuments(filter),
      ]);

      const userIds = users.map((u) => u._id);
      const [decisions, starCounts] = !users.length
        ? [[], []]
        : await Promise.all([
            RoleApplication.find({ userId: { $in: userIds } })
              .select('userId requestedRole status')
              .lean(),
            Bookmark.aggregate([
              { $match: { itemType: 'candidate', candidate: { $in: userIds } } },
              { $group: { _id: '$candidate', count: { $sum: 1 } } },
            ]),
          ]);
      const starMap = new Map(starCounts.map((entry) => [String(entry._id), entry.count]));

      const completionUpdates = [];
      const data = users.map((user) => {
        const sanitized = stripSensitiveUserFields(user);
        if (user?._id && Number(user.completionPercentage) !== sanitized.completionPercentage) {
          completionUpdates.push({
            updateOne: {
              filter: { _id: user._id },
              update: { $set: { completionPercentage: sanitized.completionPercentage } },
            },
          });
        }
        return {
          ...sanitized,
          starCount: starMap.get(String(user._id)) || 0,
          applications: decisions.filter((d) => String(d.userId) === String(user._id)),
        };
      });
      if (completionUpdates.length > 0 && typeof User.bulkWrite === 'function') {
        await User.bulkWrite(completionUpdates).catch(() => {});
      }

      res.json({
        success: true,
        data,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // Assign platform community tag to a student
  updateRoleTag: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { roleTag } = req.body;

      const canonicalTags = {
        student: 'Student',
        contributor: 'Contributor',
        promoter: 'Promoter',
        ambassador: 'Ambassador',
        maintainer: 'Maintainer',
        admin: 'Admin',
      };

      const normalizedTag = canonicalTags[String(roleTag || '').trim().toLowerCase()];
      const validTags = ['Student', 'Contributor', 'Promoter', 'Ambassador', 'Maintainer', 'Admin'];

      if (!normalizedTag || !validTags.includes(normalizedTag)) {
        return res.status(400).json({
          success: false,
          message: `Invalid student community tag. Valid tags are: ${validTags.join(', ')}`,
        });
      }

      let previousRoleTag = null;
      if (mongoose.connection.readyState === 1 || User.findById !== mongoose.Model.findById) {
        const existingStudent = await User.findById(id).select('role roleTag');
        if (existingStudent) {
          previousRoleTag = existingStudent.roleTag;
        }
      }

      const user = await User.findOneAndUpdate(
        { _id: id, role: 'student' },
        { $set: { roleTag: normalizedTag } },
        { new: true }
      ).select('-password -refreshTokens -emailVerificationOtp -emailVerificationOtpExpires -passwordResetOtp -passwordResetOtpExpires');

      if (!user) {
        const nonStudent = await User.findById(id).select('role');
        if (nonStudent && nonStudent.role !== 'student') {
          return res.status(400).json({
            success: false,
            message: `Cannot assign student community tag to account with role '${nonStudent.role}'. Community tags apply strictly to students.`,
          });
        }
        return res.status(404).json({ success: false, message: 'Student not found' });
      }

      const roleChange = classifyRoleChange(previousRoleTag, normalizedTag);
      if (roleChange.changed && user.email) {
        if (roleChange.eventType === 'assigned') {
          await emailService.sendRoleAssigned({
            to: user.email,
            name: user.name,
            assignedRole: roleChange.newRole,
          });
        } else {
          await emailService.sendRoleChanged({
            to: user.email,
            name: user.name,
            previousRole: roleChange.previousRole,
            newRole: roleChange.newRole,
          });
        }
      }

      res.json({
        success: true,
        message: `Student community tag updated to ${normalizedTag}`,
        data: user,
      });
    } catch (error) {
      next(error);
    }
  },

  // Moderate internship listing (approve, suspend, feature)
  moderateInternship: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status, isVerified, isFeatured } = req.body;

      const updateData = {};
      if (status) updateData.status = status;
      if (isVerified !== undefined) updateData.isVerified = isVerified;
      if (isFeatured !== undefined) updateData.isFeatured = isFeatured;

      const internship = await Internship.findByIdAndUpdate(
        id,
        { $set: updateData },
        { new: true }
      );

      if (!internship) {
        return res.status(404).json({ success: false, message: 'Internship not found' });
      }

      res.json({
        success: true,
        message: 'Internship moderation settings updated',
        data: internship,
      });
    } catch (error) {
      next(error);
    }
  },

  deleteInternship: async (req, res, next) => {
    try {
      const { id } = req.params;
      const internship = await Internship.findByIdAndDelete(id);
      if (!internship) {
        return res.status(404).json({ success: false, message: 'Internship not found' });
      }
      if (internship.posterImageFileId && (internship.postedBy || req.user?.id)) {
        await storageService.deleteSupersededFile({
          fileId: internship.posterImageFileId,
          userId: internship.postedBy?.toString() || req.user.id,
          context: 'admin_internship_delete_poster_cleanup',
        });
      }
      res.json({
        success: true,
        message: 'Internship posting removed successfully',
      });
    } catch (error) {
      next(error);
    }
  },

  // List verification audit requests (FIFO: oldest submitted first)
  getVerifications: async (req, res, next) => {
    try {
      const { status, search, type } = req.query || {};
      const filter = {};

      if (status && status !== 'all') {
        filter.status = status;
      }

      if (type && type !== 'all') {
        filter.type = type;
      }

      const rawRequests = await VerificationRequest.find(filter)
        .populate(
          'user',
          'name email role college course branch headline location profileIcon graduationYear graduationYearVerified collegeId collegeIdVerified studentVerificationStatus'
        )
        .sort({ createdAt: 1, _id: 1 });

      const query = typeof search === 'string' ? search.trim().toLowerCase() : '';
      const filteredRequests = query
        ? rawRequests.filter((item) => {
            const haystack = [
              item.institution,
              item.department,
              item.collegeIdCode,
              item.user?.collegeId,
              item.docName,
              ...(Array.isArray(item.documents) ? item.documents.map((d) => d?.docName) : []),
              item.user?.name,
              item.user?.email,
              item.user?.college,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            return haystack.includes(query);
          })
        : rawRequests;

      const sanitized = filteredRequests.map((item) =>
        sanitizeVerificationRequest(item, { viewerRole: 'admin' })
      );

      return res.json({
        success: true,
        data: sanitized,
      });
    } catch (error) {
      return next(error);
    }
  },

  // Review & approve/hold/reject a single verification request
  reviewVerification: async (req, res, next) => {
    try {
      const { id } = req.params;
      const {
        status,
        rejectionReason = '',
        holdReason = '',
        graduationYear,
        message = '',
        changesRequested,
      } = req.body || {};

      if (!['approved', 'on_hold', 'rejected'].includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Status must be 'approved', 'on_hold', or 'rejected'",
        });
      }

      const canReadExisting =
        mongoose.connection?.readyState === 1 ||
        VerificationRequest.findById !== mongoose.Model.findById;

      if (!canReadExisting) {
        const now = new Date();
        const request = await VerificationRequest.findByIdAndUpdate(
          id,
          {
            $set: {
              status,
              rejectionReason: status === 'rejected' ? rejectionReason || '' : '',
              holdReason: status === 'on_hold' ? holdReason || '' : '',
              reviewedBy: req.user.id,
              reviewedAt: now,
            },
          },
          { new: true }
        );

        if (!request) {
          return res.status(404).json({ success: false, message: 'Verification request not found' });
        }

        if (status === 'approved' && request.user) {
          await User.findByIdAndUpdate(request.user, {
            $set: {
              collegeIdVerified: true,
              collegeIdVerifiedAt: now,
              studentVerificationStatus: 'approved',
            },
          });
        }

        return res.json({
          success: true,
          message: `Verification request ${status}`,
          data: request,
        });
      }

      const existing = await VerificationRequest.findById(id).populate(
        'user',
        'name email role college branch graduationYear graduationYearVerified collegeIdVerified'
      );
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Verification request not found' });
      }

      const targetRole = String(existing.role || existing.user?.role || '').toLowerCase();
      const candidateGradYear =
        graduationYear !== undefined && graduationYear !== null && String(graduationYear).trim() !== ''
          ? parseGraduationYear(graduationYear)
          : parseGraduationYear(existing.graduationYear ?? existing.user?.graduationYear);

      if (
        graduationYear !== undefined &&
        graduationYear !== null &&
        String(graduationYear).trim() !== '' &&
        candidateGradYear === null
      ) {
        return res.status(400).json({
          success: false,
          message: 'Enter a valid four-digit graduation year.',
        });
      }

      if (status === 'approved' && targetRole === 'student' && candidateGradYear === null) {
        return res.status(400).json({
          success: false,
          message: 'A valid graduation year is required before approving student verification.',
        });
      }

      const cleanInternal =
        typeof req.body?.internalNote === 'string' && req.body.internalNote.trim()
          ? req.body.internalNote.trim()
          : status === 'rejected'
          ? String(rejectionReason || '').trim()
          : status === 'on_hold'
          ? String(holdReason || '').trim()
          : '';
      const cleanAdminMessage = typeof message === 'string' ? message.trim() : '';

      const now = new Date();
      const previousStatus = existing.status;
      const userId = existing.user?._id ? existing.user._id : existing.user;
      const auditEntries = [
        {
          action: status,
          actor: req.user.id,
          actorRole: 'admin',
          previousStatus,
          nextStatus: status,
          graduationYear: candidateGradYear,
          note:
            (status === 'approved' ? cleanAdminMessage : cleanInternal) ||
            `Admin marked verification as ${status}`,
          internalNote: status === 'on_hold' || status === 'rejected' ? cleanInternal : '',
          isInternal: Boolean((status === 'on_hold' || status === 'rejected') && cleanInternal),
          timestamp: now,
        },
      ];

      if (cleanAdminMessage) {
        auditEntries.push({
          action: 'message_sent',
          actor: req.user.id,
          actorRole: 'admin',
          previousStatus,
          nextStatus: status,
          graduationYear: candidateGradYear,
          note: cleanAdminMessage,
          isInternal: false,
          timestamp: now,
        });
      }

      const updateFields = {
        status,
        reviewedBy: req.user.id,
        reviewedAt: now,
        rejectionReason: status === 'rejected' ? cleanInternal : '',
        holdReason: status === 'on_hold' ? cleanInternal : '',
        changesRequested: status === 'rejected' || status === 'on_hold' ? Boolean(changesRequested ?? (status === 'rejected')) : false,
      };
      if (cleanAdminMessage) {
        updateFields.latestAdminMessage = cleanAdminMessage;
        updateFields.latestAdminMessageAt = now;
      }
      if (candidateGradYear !== null) {
        updateFields.graduationYear = candidateGradYear;
      }
      if (status === 'approved' && candidateGradYear !== null) {
        updateFields.confirmedGraduationYear = candidateGradYear;
      }

      const updatedRequest = await VerificationRequest.findByIdAndUpdate(
        id,
        {
          $set: updateFields,
          $push: { auditHistory: { $each: auditEntries } },
        },
        { new: true }
      ).populate(
        'user',
        'name email role college course branch headline location profileIcon graduationYear graduationYearVerified collegeId collegeIdVerified studentVerificationStatus'
      );

      if (userId) {
        if (status === 'approved') {
          const userSet = {
            collegeIdVerified: true,
            collegeIdVerifiedAt: now,
            studentVerificationStatus: 'approved',
          };
          if (targetRole === 'student' && candidateGradYear !== null) {
            userSet.graduationYear = candidateGradYear;
            userSet.graduationYearVerified = true;
            userSet.graduationYearVerifiedAt = now;
            userSet.graduationYearVerifiedBy = req.user.id;
          }
          await User.findByIdAndUpdate(userId, { $set: userSet });
        } else {
          const userSet = {
            collegeIdVerified: false,
            studentVerificationStatus: status,
          };
          if (candidateGradYear !== null && !existing.user?.graduationYearVerified) {
            userSet.graduationYear = candidateGradYear;
          }
          await User.findByIdAndUpdate(userId, { $set: userSet });
        }

        const notif = buildVerificationNotificationPayload({
          status,
          message,
          rejectionReason,
          holdReason,
          confirmedGraduationYear: candidateGradYear,
        });
        if (notif.desc) {
          await Notification.create({
            user: userId,
            title: notif.title,
            desc: notif.desc,
            time: 'Just now',
            unread: true,
            type: 'verification',
            link: '/verification',
          });
        }
      }

      await notifyStudentVerificationOutcomeEmail({
        status,
        previousStatus,
        userRef: userId,
        populatedUser: updatedRequest?.user,
        requestId: updatedRequest?._id || id,
        rejectionReason:
          cleanAdminMessage || (!req.body?.internalNote ? rejectionReason : '') || '',
      });

      return res.json({
        success: true,
        message: `Verification request ${status}`,
        data: sanitizeVerificationRequest(updatedRequest || existing, { viewerRole: 'admin' }),
      });
    } catch (error) {
      return next(error);
    }
  },

  // Batch save & approve staged admin verification changes consistently
  batchReviewVerifications: async (req, res, next) => {
    try {
      const decisions = Array.isArray(req.body?.decisions) ? req.body.decisions : [];
      if (decisions.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Provide at least one staged verification decision to save.',
        });
      }

      const requestIds = decisions.map((item) => item?.id).filter(Boolean);
      if (requestIds.length !== decisions.length || requestIds.some((id) => !mongoose.isValidObjectId(id))) {
        return res.status(400).json({
          success: false,
          message: 'All staged verification decisions must include a valid request ID.',
        });
      }

      const loaded = await VerificationRequest.find({ _id: { $in: requestIds } }).populate(
        'user',
        'name email role college course branch graduationYear graduationYearVerified collegeIdVerified studentVerificationStatus'
      );
      const byId = new Map(loaded.map((doc) => [String(doc._id), doc]));

      // Validate all staged decisions before persisting any changes
      const prepared = [];
      const errors = [];

      for (const decision of decisions) {
        const reqDoc = byId.get(String(decision.id));
        if (!reqDoc) {
          errors.push({ id: String(decision.id), message: 'Verification request not found.' });
          continue;
        }

        const targetRole = String(reqDoc.role || reqDoc.user?.role || '').toLowerCase();
        const nextStatus = decision.status || reqDoc.status;
        if (!['pending', 'on_hold', 'approved', 'rejected'].includes(nextStatus)) {
          errors.push({ id: String(decision.id), message: `Unsupported status "${nextStatus}".` });
          continue;
        }

        const hasGradYearInput =
          decision.graduationYear !== undefined &&
          decision.graduationYear !== null &&
          String(decision.graduationYear).trim() !== '';
        const parsedGradYear = hasGradYearInput
          ? parseGraduationYear(decision.graduationYear)
          : parseGraduationYear(reqDoc.graduationYear ?? reqDoc.user?.graduationYear);

        if (hasGradYearInput && parsedGradYear === null) {
          errors.push({
            id: String(decision.id),
            message: `${reqDoc.user?.name || 'Applicant'}: enter a valid four-digit graduation year.`,
          });
          continue;
        }

        if (nextStatus === 'approved' && targetRole === 'student' && parsedGradYear === null) {
          errors.push({
            id: String(decision.id),
            message: `${reqDoc.user?.name || 'Student'}: graduation year is required before approval.`,
          });
          continue;
        }

        const cleanMessage = typeof decision.message === 'string' ? decision.message.trim() : '';
        const cleanInternalNote =
          typeof decision.internalNote === 'string' ? decision.internalNote.trim() : '';
        const cleanHoldReason = typeof decision.holdReason === 'string' ? decision.holdReason.trim() : '';
        const cleanRejectReason =
          typeof decision.rejectionReason === 'string' ? decision.rejectionReason.trim() : '';
        const effectiveInternalNote =
          cleanInternalNote ||
          (nextStatus === 'on_hold'
            ? cleanHoldReason
            : nextStatus === 'rejected'
            ? cleanRejectReason
            : '');
        const statusChanged = nextStatus !== reqDoc.status;
        const gradYearChanged =
          hasGradYearInput &&
          parsedGradYear !== parseGraduationYear(reqDoc.graduationYear ?? reqDoc.user?.graduationYear);

        if (statusChanged && nextStatus === 'on_hold' && !effectiveInternalNote) {
          errors.push({
            id: String(decision.id),
            message: `${reqDoc.user?.name || 'Applicant'}: an internal admin note is required to stage Hold.`,
          });
          continue;
        }

        if (statusChanged && nextStatus === 'rejected' && !cleanMessage) {
          errors.push({
            id: String(decision.id),
            message: `${reqDoc.user?.name || 'Applicant'}: a Message to Student is required to stage Reject / Changes.`,
          });
          continue;
        }

        if (!statusChanged && !gradYearChanged && !cleanMessage && !effectiveInternalNote) {
          errors.push({
            id: String(decision.id),
            message: `${reqDoc.user?.name || 'Request'}: no valid changes staged.`,
          });
          continue;
        }

        prepared.push({
          reqDoc,
          targetRole,
          nextStatus,
          statusChanged,
          parsedGradYear,
          gradYearChanged,
          cleanMessage,
          effectiveInternalNote,
          changesRequested: Boolean(
            decision.changesRequested ?? (nextStatus === 'rejected' || nextStatus === 'on_hold')
          ),
        });
      }

      if (errors.length > 0) {
        return res.status(400).json({
          success: false,
          message: errors[0].message,
          errors,
        });
      }

      const now = new Date();
      const updatedRecords = [];

      for (const item of prepared) {
        const {
          reqDoc,
          targetRole,
          nextStatus,
          statusChanged,
          parsedGradYear,
          gradYearChanged,
          cleanMessage,
          effectiveInternalNote,
          changesRequested,
        } = item;

        const userId = reqDoc.user?._id ? reqDoc.user._id : reqDoc.user;
        const auditEntries = [];
        const previousStatus = reqDoc.status;

        if (gradYearChanged && !statusChanged) {
          auditEntries.push({
            action: 'graduation_year_updated',
            actor: req.user.id,
            actorRole: 'admin',
            previousStatus,
            nextStatus,
            graduationYear: parsedGradYear,
            note: `Graduation year set to ${parsedGradYear}`,
            timestamp: now,
          });
        }

        if (statusChanged) {
          auditEntries.push({
            action: nextStatus,
            actor: req.user.id,
            actorRole: 'admin',
            previousStatus,
            nextStatus,
            graduationYear: parsedGradYear,
            note:
              (nextStatus === 'approved' ? cleanMessage : effectiveInternalNote) ||
              `Admin updated status to ${nextStatus}`,
            internalNote:
              nextStatus === 'on_hold' || nextStatus === 'rejected' ? effectiveInternalNote : '',
            isInternal: Boolean(
              (nextStatus === 'on_hold' || nextStatus === 'rejected') && effectiveInternalNote
            ),
            timestamp: now,
          });
        }

        if (cleanMessage) {
          auditEntries.push({
            action: 'message_sent',
            actor: req.user.id,
            actorRole: 'admin',
            previousStatus,
            nextStatus,
            graduationYear: parsedGradYear,
            note: cleanMessage,
            isInternal: false,
            timestamp: now,
          });
        }

        const setFields = {
          status: nextStatus,
          reviewedBy: req.user.id,
          reviewedAt: now,
          changesRequested:
            nextStatus === 'approved' ? false : nextStatus === 'rejected' || nextStatus === 'on_hold' ? changesRequested : reqDoc.changesRequested,
        };
        if (cleanMessage) {
          setFields.latestAdminMessage = cleanMessage;
          setFields.latestAdminMessageAt = now;
        }
        if (parsedGradYear !== null) {
          setFields.graduationYear = parsedGradYear;
        }
        if (nextStatus === 'approved' && parsedGradYear !== null) {
          setFields.confirmedGraduationYear = parsedGradYear;
          setFields.holdReason = '';
          setFields.rejectionReason = '';
        } else if (nextStatus === 'on_hold') {
          setFields.holdReason = effectiveInternalNote || reqDoc.holdReason || '';
        } else if (nextStatus === 'rejected') {
          setFields.rejectionReason = effectiveInternalNote || reqDoc.rejectionReason || '';
        }

        const updatedDoc = await VerificationRequest.findByIdAndUpdate(
          reqDoc._id,
          {
            $set: setFields,
            ...(auditEntries.length ? { $push: { auditHistory: { $each: auditEntries } } } : {}),
          },
          { new: true }
        ).populate(
          'user',
          'name email role college course branch headline location profileIcon graduationYear graduationYearVerified collegeId collegeIdVerified studentVerificationStatus'
        );

        if (userId) {
          if (nextStatus === 'approved') {
            const userSet = {
              collegeIdVerified: true,
              collegeIdVerifiedAt: now,
              studentVerificationStatus: 'approved',
            };
            if (targetRole === 'student' && parsedGradYear !== null) {
              userSet.graduationYear = parsedGradYear;
              userSet.graduationYearVerified = true;
              userSet.graduationYearVerifiedAt = now;
              userSet.graduationYearVerifiedBy = req.user.id;
            }
            await User.findByIdAndUpdate(userId, { $set: userSet });
          } else if (statusChanged || gradYearChanged) {
            const userSet = {};
            if (statusChanged) {
              userSet.collegeIdVerified = false;
              userSet.studentVerificationStatus = nextStatus;
            }
            if (parsedGradYear !== null && !reqDoc.user?.graduationYearVerified) {
              userSet.graduationYear = parsedGradYear;
            }
            if (Object.keys(userSet).length > 0) {
              await User.findByIdAndUpdate(userId, { $set: userSet });
            }
          }

          if (statusChanged || cleanMessage) {
            const notif = buildVerificationNotificationPayload({
              status: statusChanged ? nextStatus : 'message',
              message: cleanMessage,
              confirmedGraduationYear: parsedGradYear,
            });
            if (notif.desc) {
              await Notification.create({
                user: userId,
                title: notif.title,
                desc: notif.desc,
                time: 'Just now',
                unread: true,
                type: 'verification',
                link: '/verification',
              });
            }
          }

          if (statusChanged) {
            await notifyStudentVerificationOutcomeEmail({
              status: nextStatus,
              previousStatus: reqDoc.status,
              userRef: userId,
              populatedUser: updatedDoc?.user || reqDoc.user,
              requestId: reqDoc._id,
              rejectionReason: cleanMessage || '',
            });
          }
        }

        updatedRecords.push(
          sanitizeVerificationRequest(updatedDoc || reqDoc, { viewerRole: 'admin' })
        );
      }

      return res.json({
        success: true,
        message: `Saved ${updatedRecords.length} verification update${updatedRecords.length === 1 ? '' : 's'}.`,
        data: updatedRecords,
      });
    } catch (error) {
      return next(error);
    }
  },

  // Direct notification message from admin to verification applicant
  sendVerificationMessage: async (req, res, next) => {
    try {
      const { id } = req.params;
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: 'Invalid verification ID' });
      }
      if (!message) {
        return res.status(400).json({ success: false, message: 'Message text is required.' });
      }

      const existing = await VerificationRequest.findById(id);
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Verification request not found' });
      }

      const now = new Date();
      const updated = await VerificationRequest.findByIdAndUpdate(
        id,
        {
          $set: {
            latestAdminMessage: message,
            latestAdminMessageAt: now,
          },
          $push: {
            auditHistory: {
              action: 'message_sent',
              actor: req.user.id,
              actorRole: 'admin',
              previousStatus: existing.status,
              nextStatus: existing.status,
              graduationYear: existing.graduationYear ?? null,
              note: message,
              timestamp: now,
            },
          },
        },
        { new: true }
      ).populate(
        'user',
        'name email role college course branch headline location profileIcon graduationYear graduationYearVerified collegeId collegeIdVerified studentVerificationStatus'
      );

      if (existing.user) {
        await Notification.create({
          user: existing.user,
          title: 'Message Regarding Your Verification',
          desc: message,
          time: 'Just now',
          unread: true,
          type: 'verification',
          link: '/verification',
        });
      }

      return res.json({
        success: true,
        message: 'Notification sent to student.',
        data: sanitizeVerificationRequest(updated || existing, { viewerRole: 'admin' }),
      });
    } catch (error) {
      return next(error);
    }
  },

  // List support tickets with status filter, search, and pagination
  getTickets: async (req, res, next) => {
    try {
      const { status, search, page = 1, limit = 50 } = req.query;
      const filter = {};

      if (status && status !== 'all') {
        const norm = status.toLowerCase().trim();
        if (norm === 'open' || norm === 'pending') {
          // Open queue covers all un-resolved operational states
          filter.status = { $in: ['new', 'viewed', 'in_progress', 'waiting_user', 'reopened', 'open'] };
        } else if (norm === 'resolved') {
          filter.status = { $in: ['resolved', 'closed'] };
        } else {
          filter.status = norm;
        }
      }

      if (search && search.trim()) {
        const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escaped, 'i');
        filter.$or = [
          { name: regex },
          { email: regex },
          { subject: regex },
          { category: regex },
          { message: regex },
        ];
      }

      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));
      const skip = (pageNum - 1) * limitNum;

      const [tickets, total] = await Promise.all([
        SupportTicket.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limitNum),
        SupportTicket.countDocuments(filter),
      ]);

      res.json({
        success: true,
        data: tickets,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // Get ticket details by ID. Automatically advances 'new' -> 'viewed' for distinct status tracking.
  getTicketById: async (req, res, next) => {
    try {
      const { id } = req.params;
      const ticket = await SupportTicket.findById(id).populate(
        'userId',
        'name email role college profileIcon'
      );

      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Ticket not found' });
      }

      // Automatically transition from 'new' to 'viewed' upon first admin inspection
      if (ticket.status === 'new') {
        ticket.status = 'viewed';
        ticket.statusHistory.push({
          status: 'viewed',
          changedBy: req.user?.name || 'Administrator',
          changedById: req.user?.id || null,
          changedAt: new Date(),
          notes: 'Opened and inspected by admin',
        });
        await ticket.save();
      }

      res.json({
        success: true,
        data: ticket,
      });
    } catch (error) {
      next(error);
    }
  },

  // Update ticket resolution status and optional notes
  updateTicket: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status, response, notes } = req.body;

      const validStatuses = [
        'new',
        'viewed',
        'in_progress',
        'waiting_user',
        'resolved',
        'reopened',
        'open',
        'closed',
      ];

      const ticket = await SupportTicket.findById(id);
      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Support ticket not found' });
      }

      if (status) {
        if (!validStatuses.includes(status)) {
          return res.status(400).json({
            success: false,
            message: `Invalid status. Valid ticket statuses are: ${validStatuses.join(', ')}`,
          });
        }
        ticket.status = status;
        ticket.statusHistory.push({
          status,
          changedBy: req.user?.name || 'Administrator',
          changedById: req.user?.id || null,
          changedAt: new Date(),
          notes: notes || `Status changed to ${status.replace('_', ' ')}`,
        });
      }

      if (response !== undefined) {
        ticket.response = response;
      }

      await ticket.save();

      res.json({
        success: true,
        message: `Ticket updated to ${ticket.status}`,
        data: ticket,
      });
    } catch (error) {
      next(error);
    }
  },

  // Submit an official admin reply, append to ticket conversation, update status, and notify user
  replyTicket: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { message, status } = req.body;

      if (!message || !message.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Reply message cannot be empty',
        });
      }

      const ticket = await SupportTicket.findById(id);
      if (!ticket) {
        return res.status(404).json({ success: false, message: 'Support ticket not found' });
      }

      const trimmedMessage = message.trim();
      const adminName = req.user?.name || 'ShowMySkills Support';

      // 1. Record reply in conversation history
      ticket.replies.push({
        senderRole: 'admin',
        senderName: adminName,
        senderId: req.user?.id || null,
        message: trimmedMessage,
        createdAt: new Date(),
      });

      // Backward compatible response field
      ticket.response = trimmedMessage;

      // 2. Update status (defaults to waiting_user upon reply, unless explicitly specified)
      const targetStatus = status || 'waiting_user';
      ticket.status = targetStatus;
      ticket.statusHistory.push({
        status: targetStatus,
        changedBy: adminName,
        changedById: req.user?.id || null,
        changedAt: new Date(),
        notes: `Admin replied: "${trimmedMessage.slice(0, 60)}${trimmedMessage.length > 60 ? '...' : ''}"`,
      });

      await ticket.save();

      // 3. Locate recipient user and dispatch notification to their notification center
      let recipientUser = null;
      if (ticket.userId) {
        recipientUser = await User.findById(ticket.userId).select('_id email name');
      }
      if (!recipientUser && ticket.email) {
        recipientUser = await User.findOne({ email: ticket.email.toLowerCase().trim() }).select('_id email name');
      }

      if (recipientUser) {
        await Notification.create({
          user: recipientUser._id,
          title: `Support Reply: ${ticket.subject}`,
          desc:
            trimmedMessage.length > 120
              ? `${trimmedMessage.slice(0, 117)}...`
              : trimmedMessage,
          type: 'support_reply',
          time: 'Just now',
          unread: true,
          link: `/help?ticketId=${ticket._id}`,
        });
      }

      res.status(200).json({
        success: true,
        message: 'Reply sent successfully and user notified',
        data: ticket,
        notifiedUser: Boolean(recipientUser),
      });
    } catch (error) {
      next(error);
    }
  },

  // Telemetry and system analytics
  getAnalytics: async (req, res, next) => {
    try {
      const [studentCount, companyCount, activeInternships, totalApplications] = await Promise.all([
        User.countDocuments({ role: 'student' }),
        User.countDocuments({ role: 'company' }),
        Internship.countDocuments({ status: 'active' }),
        Application.countDocuments(),
      ]);

      const [shortlistedCount, interviewCount, acceptedCount, skillsAgg, collegeAgg] = await Promise.all([
        Application.countDocuments({ status: { $in: ['shortlisted', 'Shortlisted'] } }),
        Application.countDocuments({ status: { $in: ['interviewing', 'Interviewing'] } }),
        Application.countDocuments({ status: { $in: ['accepted', 'Offered', 'hired', 'Hired'] } }),
        User.aggregate([
          { $match: { role: 'student', primarySkills: { $exists: true, $ne: [] } } },
          { $unwind: '$primarySkills' },
          { $group: { _id: '$primarySkills', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 5 },
        ]),
        User.aggregate([
          { $match: { role: 'student', college: { $exists: true, $ne: '' } } },
          { $group: { _id: '$college', verifiedStudents: { $sum: 1 } } },
          { $sort: { verifiedStudents: -1 } },
          { $limit: 5 },
        ]),
      ]);

      const shortlistRate = totalApplications > 0
        ? `${Math.round((shortlistedCount / totalApplications) * 100)}%`
        : '0%';

      const topSkills = skillsAgg.map((s) => ({
        skill: s._id,
        demand: Math.min(100, Math.round((s.count / (studentCount || 1)) * 100)),
        count: `${s.count} Candidates`,
      }));

      const collegeLeaderboard = collegeAgg.map((c, idx) => ({
        rank: idx + 1,
        name: c._id,
        verifiedStudents: c.verifiedStudents,
        hires: 0,
      }));

      const funnel = totalApplications > 0
        ? [
            { stage: 'Applications Submitted', count: totalApplications, percent: '100%' },
            { stage: 'Recruiter Shortlisted', count: shortlistedCount, percent: `${Math.round((shortlistedCount / totalApplications) * 100)}%` },
            { stage: 'Interviews Scheduled', count: interviewCount, percent: `${Math.round((interviewCount / totalApplications) * 100)}%` },
            { stage: 'Offers & PPOs Accepted', count: acceptedCount, percent: `${Math.round((acceptedCount / totalApplications) * 100)}%` },
          ]
        : [];

      res.json({
        success: true,
        data: {
          kpi: {
            registeredStudents: studentCount,
            partnerCompanies: companyCount,
            activeInternships,
            totalApplications,
            shortlistRate,
          },
          topSkills,
          funnel,
          collegeLeaderboard,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  getColleges: async (_req, res, next) => {
    try {
      const colleges = await listCollegesForAdmin();
      return res.json({ success: true, data: colleges });
    } catch (error) {
      next(error);
    }
  },

  deleteCollege: async (req, res, next) => {
    try {
      const name = String(req.body?.name || req.query?.name || '').trim();
      const mergeInto = String(req.body?.mergeInto || '').trim();
      if (!name) {
        return res.status(400).json({ success: false, message: 'College name is required.' });
      }
      const result = await removeCollegeFromDatabase(name, mergeInto);
      const colleges = await listCollegesForAdmin();
      return res.json({
        success: true,
        message: mergeInto
          ? `Merged "${name}" into "${mergeInto}".`
          : `Removed "${name}" from database.`,
        data: { ...result, colleges },
      });
    } catch (error) {
      next(error);
    }
  },

  updateCollege: async (req, res, next) => {
    try {
      const name = String(req.body?.name || '').trim();
      const newName = String(req.body?.newName || '').trim();
      if (!name || !newName) {
        return res.status(400).json({
          success: false,
          message: 'Both existing college name and new college name are required.',
        });
      }
      const result = await renameCollegeInDatabase(name, newName);
      const colleges = await listCollegesForAdmin();
      return res.json({
        success: true,
        message: `Updated "${name}" to "${newName}".`,
        data: { ...result, colleges },
      });
    } catch (error) {
      next(error);
    }
  },

  deleteUser: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: 'Invalid user ID.' });
      }
      if (String(req.user?.id || req.user?._id) === String(id)) {
        return res.status(403).json({
          success: false,
          message: 'Administrators cannot delete their own account.',
        });
      }

      const user = await User.findById(id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      const roles = Array.isArray(user.roles) && user.roles.length ? user.roles : [user.role];
      if (roles.includes('admin') || user.role === 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Remove Admin privileges before deleting this account.',
        });
      }

      // Collect all centralized storage fileIds for cleanup
      const fileIds = new Set();
      const addFileId = (val) => {
        if (typeof val === 'string' && val.trim()) fileIds.add(val.trim());
      };
      addFileId(user.profileIconFileId);
      addFileId(user.resumeFileId);
      addFileId(user.collegeIdDocumentFileId);
      addFileId(user.companyProfile?.logoFileId);
      addFileId(user.companyProfile?.backgroundImageFileId);
      if (Array.isArray(user.applicationResumes)) {
        user.applicationResumes.forEach((entry) => addFileId(entry?.fileId));
      }

      const [verifications, companyInternships, userConversations] = await Promise.all([
        VerificationRequest.find({ user: id }).select('docFileId documents.docFileId').lean(),
        Internship.find({ company: id }).select('_id posterImageFileId').lean(),
        Conversation.find({ participants: id }).select('_id').lean(),
      ]);

      verifications.forEach((v) => {
        addFileId(v?.docFileId);
        if (Array.isArray(v?.documents)) {
          v.documents.forEach((doc) => addFileId(doc?.docFileId));
        }
      });

      const companyInternshipIds = companyInternships.map((item) => item._id);
      companyInternships.forEach((item) => addFileId(item?.posterImageFileId));
      const conversationIds = userConversations.map((c) => c._id);

      if (fileIds.size > 0 && storageService.isConfigured()) {
        await Promise.allSettled(
          Array.from(fileIds).map((fileId) =>
            storageService.deleteSupersededFile({
              fileId,
              userId: String(id),
              context: 'admin_delete_user',
            })
          )
        );
      }

      const normalizedEmail = String(user.email || '').trim().toLowerCase();
      await Promise.all([
        companyInternshipIds.length
          ? Application.deleteMany({ internship: { $in: companyInternshipIds } })
          : Promise.resolve(),
        companyInternshipIds.length
          ? Bookmark.deleteMany({ internship: { $in: companyInternshipIds } })
          : Promise.resolve(),
        companyInternshipIds.length
          ? InternshipAction.deleteMany({ internship: { $in: companyInternshipIds } })
          : Promise.resolve(),
        Internship.deleteMany({ company: id }),
        Application.deleteMany({ student: id }),
        Bookmark.deleteMany({ $or: [{ user: id }, { candidate: id }] }),
        VerificationRequest.deleteMany({ user: id }),
        RoleApplication.deleteMany({ userId: id }),
        Notification.deleteMany({ user: id }),
        SupportTicket.deleteMany({ user: id }),
        SkillSubmission.deleteMany({ student: id }),
        InternshipAction.deleteMany({ student: id }),
        normalizedEmail ? OtpVerification.deleteMany({ target: normalizedEmail }) : Promise.resolve(),
        conversationIds.length
          ? Message.deleteMany({ conversation: { $in: conversationIds } })
          : Message.deleteMany({ sender: id }),
        Conversation.deleteMany({ participants: id }),
      ]);

      await Audit.create({
        actorId: req.user?.id || req.user?._id,
        targetUserId: id,
        action: 'account.admin_delete',
        reason: `Completely deleted ${user.role || 'user'} (${normalizedEmail || id}) by administrator`,
        previousRoles: roles,
        updatedRoles: [],
        requestId: req.requestId,
      });

      await User.deleteOne({ _id: id });

      return res.json({
        success: true,
        message: `Deleted ${user.name || normalizedEmail || 'account'} completely from the system.`,
      });
    } catch (error) {
      next(error);
    }
  },

  getUserById: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: 'Invalid user ID.' });
      }
      const user = await User.findById(id).select(ADMIN_USER_EXCLUDE_SELECT);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }
      return res.json({
        success: true,
        data: stripSensitiveUserFields(user),
      });
    } catch (error) {
      next(error);
    }
  },

  updateUser: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: 'Invalid user ID.' });
      }
      const user = await User.findById(id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found.' });
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const stringFields = [
        'name',
        'phone',
        'headline',
        'bio',
        'location',
        'experienceLevel',
        'college',
        'course',
        'branch',
        'department',
        'portfolioUrl',
        'githubUrl',
        'linkedinUrl',
        'openToWorkMessage',
      ];

      for (const field of stringFields) {
        if (field in body && typeof body[field] === 'string') {
          user[field] = body[field].trim();
        }
      }

      if ('email' in body && typeof body.email === 'string') {
        const nextEmail = body.email.trim().toLowerCase();
        if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
          return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
        }
        if (nextEmail !== String(user.email || '').toLowerCase()) {
          const conflict = await User.findOne({ email: nextEmail, _id: { $ne: id } }).select('_id');
          if (conflict) {
            return res.status(409).json({ success: false, message: 'Email address is already in use.' });
          }
          user.email = nextEmail;
        }
      }

      if ('username' in body && typeof body.username === 'string') {
        const nextUsername = body.username
          .trim()
          .replace(/^@+/, '')
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '');
        if (nextUsername && nextUsername !== String(user.username || '').toLowerCase()) {
          const conflict = await User.findOne({ username: nextUsername, _id: { $ne: id } }).select('_id');
          if (conflict) {
            return res.status(409).json({ success: false, message: 'Username is already taken.' });
          }
          user.username = nextUsername;
        } else if (!nextUsername) {
          user.username = undefined;
        }
      }

      if ('graduationYear' in body) {
        if (body.graduationYear === '' || body.graduationYear === null) {
          user.graduationYear = undefined;
        } else {
          const parsedYear = Number(body.graduationYear);
          if (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > 2200) {
            return res.status(400).json({ success: false, message: 'Graduation year must be between 1900 and 2200.' });
          }
          user.graduationYear = parsedYear;
        }
      }

      if ('interests' in body) {
        if (Array.isArray(body.interests)) {
          user.interests = body.interests.map((item) => String(item || '').trim()).filter(Boolean);
        } else if (typeof body.interests === 'string') {
          user.interests = body.interests
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
        }
      }

      for (const boolField of ['emailVerified', 'collegeIdVerified', 'graduationYearVerified', 'profilePhotoFaceVerified']) {
        if (boolField in body && typeof body[boolField] === 'boolean') {
          user[boolField] = body[boolField];
        }
      }

      if (body.companyProfile && typeof body.companyProfile === 'object') {
        user.companyProfile = user.companyProfile || {};
        for (const field of ['companyName', 'tagline', 'aboutCompany', 'industryType', 'companySize', 'location', 'website', 'linkedin']) {
          if (field in body.companyProfile && typeof body.companyProfile[field] === 'string') {
            user.companyProfile[field] = body.companyProfile[field].trim();
          }
        }
        if ('establishedYear' in body.companyProfile) {
          const yr = Number(body.companyProfile.establishedYear);
          user.companyProfile.establishedYear = Number.isInteger(yr) && yr > 1800 ? yr : undefined;
        }
        if ('isVerified' in body.companyProfile && typeof body.companyProfile.isVerified === 'boolean') {
          user.companyProfile.isVerified = body.companyProfile.isVerified;
        }
      }

      if (body.collegeProfile && typeof body.collegeProfile === 'object') {
        user.collegeProfile = user.collegeProfile || {};
        for (const field of ['collegeName', 'collegeType', 'aboutCollege', 'website', 'linkedin', 'pincode']) {
          if (field in body.collegeProfile && typeof body.collegeProfile[field] === 'string') {
            user.collegeProfile[field] = body.collegeProfile[field].trim();
          }
        }
        for (const numField of ['establishedYear', 'numberOfStudents']) {
          if (numField in body.collegeProfile) {
            const num = Number(body.collegeProfile[numField]);
            user.collegeProfile[numField] = Number.isFinite(num) && num > 0 ? num : undefined;
          }
        }
      }

      user.completionPercentage = calculateProfileCompletion(user.toObject());
      await user.save();

      await Audit.create({
        actorId: req.user?.id || req.user?._id,
        targetUserId: id,
        action: 'account.admin_update',
        reason: `Updated user details for ${user.email || id} by administrator`,
        requestId: req.requestId,
      });

      return res.json({
        success: true,
        message: 'User details updated successfully.',
        data: stripSensitiveUserFields(user),
      });
    } catch (error) {
      next(error);
    }
  },
};
