import {
  getInternships,
  getInternshipById,
  createInternship,
  updateInternship,
  deleteInternship,
  getCompanyDefaultQuestions,
  updateCompanyDefaultQuestions,
} from '../services/internshipService.js';
import { storageService } from '../services/storageService.js';
import Application from '../models/Application.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { isVerifiedCampusAmbassador } from '../utils/ambassadorAuth.js';
import { evaluateStudentEligibility } from '../utils/studentVerificationPolicy.js';
import mongoose from 'mongoose';
import {
  applyEffectiveInternshipStatus,
  isInternshipDeadlinePassed,
  normalizeApplicationDeadline,
} from '../utils/internshipDeadline.js';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

const presentationFields = new Set(['description', 'posterImage', 'posterImageFileId']);

export const listInternships = async (req, res, next) => {
  try {
    const result = await getInternships(req.query);

    return res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
    });
  } catch (error) {
    next(error);
  }
};

export const internshipDetails = async (req, res, next) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        code: 'LOGIN_REQUIRED',
        message: 'Please log in to view full internship details.',
      });
    }

    const actorRole = String(req.user.role || '').trim().toLowerCase();
    if (actorRole === 'student') {
      const student = await User.findById(req.user.id).select(
        'role graduationYear graduationYearVerified collegeIdVerified studentVerificationStatus pendingVerificationActionCount collegeIdDocument collegeIdDocumentFileId'
      );
      if (!student) {
        return res.status(404).json({ success: false, message: 'Student account not found' });
      }
      const eligibility = evaluateStudentEligibility(student);
      if (!eligibility.canOpenDetails) {
        return res.status(403).json({
          success: false,
          code: eligibility.blockCode || 'VERIFICATION_REQUIRED',
          verificationStatus: eligibility.verificationStatus,
          graduationExpired: eligibility.graduationExpired,
          message: eligibility.blockMessage,
          data: { eligibility },
        });
      }
    }

    const internship = await getInternshipById(req.params.id);

    return res.status(200).json({
      success: true,
      data: internship,
    });
  } catch (error) {
    next(error);
  }
};

export const createNewInternship = async (req, res, next) => {
  try {
    const isAmbassador = await isVerifiedCampusAmbassador(req.user);
    if (req.user && !['company', 'admin'].includes(req.user.role) && !isAmbassador) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only company, admin, or verified Campus Ambassador accounts can create internship postings',
      });
    }

    const userId = req.user ? req.user.id : null;
    const internship = await createInternship(req.body, userId);

    return res.status(201).json({
      success: true,
      message: 'Internship posting created successfully',
      data: applyEffectiveInternshipStatus(internship),
    });
  } catch (error) {
    next(error);
  }
};

export const getMyDefaultApplicationQuestions = async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== 'company') {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only company accounts can view default application questions',
      });
    }

    const defaultQuestions = await getCompanyDefaultQuestions(req.user.id);
    return res.status(200).json({
      success: true,
      data: defaultQuestions,
    });
  } catch (error) {
    next(error);
  }
};

export const updateMyDefaultApplicationQuestions = async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== 'company') {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only company accounts can update default application questions',
      });
    }

    const questions = req.body?.questions ?? req.body?.defaultApplicationQuestions ?? [];
    const saved = await updateCompanyDefaultQuestions(req.user.id, questions);

    return res.status(200).json({
      success: true,
      message: 'Default application questions saved',
      data: saved,
    });
  } catch (error) {
    next(error);
  }
};

export const updateExistingInternship = async (req, res, next) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Authenticated user required',
      });
    }

    const actorRole = String(req.user.role || '').trim().toLowerCase();
    const isAmbassador = await isVerifiedCampusAmbassador(req.user);
    if (!['company', 'admin'].includes(actorRole) && !isAmbassador) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only company, admin, or verified Campus Ambassador accounts can manage internship postings',
      });
    }

    const existing = await getInternshipById(req.params.id);

    // Company-level authorization: companies can only manage their own postings
    if (actorRole === 'company' || isAmbassador) {
      const isOwner =
        existing.postedBy && existing.postedBy.toString() === req.user.id.toString();

      if (!isOwner) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: You can only manage your own internship postings',
        });
      }
    }

    const updateBody = { ...req.body };
    delete updateBody.postedBy;
    const posterChangedWithoutNewId =
      updateBody.posterImage !== undefined &&
      updateBody.posterImage !== existing.posterImage &&
      updateBody.posterImageFileId === undefined;
    if ((updateBody.posterImage === '' && updateBody.posterImageFileId === undefined) || posterChangedWithoutNewId) {
      updateBody.posterImageFileId = '';
    }

    const hasDeadlineInBody = Object.prototype.hasOwnProperty.call(updateBody, 'applicationDeadline');
    if (hasDeadlineInBody) {
      const deadlineCheck = normalizeApplicationDeadline(updateBody.applicationDeadline);
      if (!deadlineCheck.valid) {
        return res.status(400).json({
          success: false,
          message: deadlineCheck.message,
        });
      }
      updateBody.applicationDeadline = deadlineCheck.value;
    }

    const requestedFields = Object.keys(updateBody);
    const canQueryApplications =
      mongoose.connection?.readyState === 1 || Application.exists !== mongoose.Model?.exists;
    const hasApplicants =
      existing.applicantsCount > 0 ||
      (actorRole === 'company' && canQueryApplications && (await Application.exists({ internship: existing._id })));
    if (actorRole === 'company' && hasApplicants) {
      const lockedFields = requestedFields.filter((field) => {
        if (presentationFields.has(field) || field === 'status') return false;
        if (field === 'applicationDeadline') return false;
        return !isDeepStrictEqual(updateBody[field], existing[field]);
      });
      if (lockedFields.length) {
        return res.status(409).json({
          success: false,
          message: 'This posting has applicants. Only the poster, description, status, and application end date can be edited.',
          lockedFields,
        });
      }
      if ('status' in updateBody && !['active', 'closed'].includes(updateBody.status)) {
        return res.status(409).json({ success: false, message: 'Only closing and reopening are available for this posting.' });
      }
    }

    const effectiveNextDeadline = hasDeadlineInBody
      ? updateBody.applicationDeadline
      : existing.applicationDeadline;
    const nextDeadlinePassed = isInternshipDeadlinePassed({ applicationDeadline: effectiveNextDeadline });

    if (hasDeadlineInBody) {
      if (nextDeadlinePassed) {
        updateBody.status = 'closed';
      } else if (
        existing.status === 'closed' &&
        Boolean(existing.applicationDeadline) &&
        updateBody.status !== 'closed'
      ) {
        // Reopen automatically when extending/clearing a deadline that had closed the posting
        updateBody.status = 'active';
      }
    } else if (updateBody.status === 'active' && nextDeadlinePassed) {
      return res.status(400).json({
        success: false,
        code: 'DEADLINE_EXPIRED',
        message: 'This posting’s application end date has already passed. Extend or clear the end date before reopening.',
      });
    }

    const updated = await updateInternship(req.params.id, updateBody);
    const editedFields = [
      ['description', 'description'],
      ['posterImage', 'poster image'],
      ['status', 'posting availability'],
    ].filter(([field]) => field in updateBody && String(existing[field] || '') !== String(updated[field] || ''));

    const canQueryApplicantRecipients =
      mongoose.connection?.readyState === 1 || Application.distinct !== mongoose.Model?.distinct;
    if (actorRole === 'company' && hasApplicants && editedFields.length && canQueryApplicantRecipients) {
      const editKey = createHash('sha256').update(JSON.stringify([
        String(existing._id),
        existing.updatedAt,
        editedFields.map(([field]) => [field, updated[field]]),
      ])).digest('hex');
      const recipients = await Application.distinct('student', { internship: existing._id });
      if (recipients.length) {
        await Notification.bulkWrite(recipients.map((user) => ({
          updateOne: {
            filter: { user, editKey },
            update: { $setOnInsert: {
              user,
              editKey,
              title: 'Internship posting updated',
              desc: `${updated.company} updated the ${editedFields.map(([, label]) => label).join(' and ')} for ${updated.role}.`,
              link: `/internships/details?id=${existing._id}`,
              type: 'application',
              unread: true,
            } },
            upsert: true,
          },
        })), { ordered: false }).catch((error) => {
          if (!error.writeErrors?.length || error.writeErrors.some((item) => item.code !== 11000)) throw error;
        });
      }
    }

    const posterWasReplacedOrCleared =
      existing.posterImageFileId &&
      (updateBody.posterImage === '' ||
        (updateBody.posterImageFileId !== undefined &&
          updateBody.posterImageFileId !== existing.posterImageFileId) ||
        (updateBody.posterImage !== undefined &&
          updateBody.posterImage !== existing.posterImage));

    if (posterWasReplacedOrCleared && (existing.postedBy || req.user?.id)) {
      await storageService.deleteSupersededFile({
        fileId: existing.posterImageFileId,
        userId: existing.postedBy?.toString() || req.user.id,
        context: 'internship_update_poster_replace',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Internship posting updated successfully',
      data: applyEffectiveInternshipStatus(updated),
    });
  } catch (error) {
    next(error);
  }
};

export const removeInternship = async (req, res, next) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Authenticated user required',
      });
    }

    const actorRole = String(req.user.role || '').trim().toLowerCase();
    const isAmbassador = await isVerifiedCampusAmbassador(req.user);
    if (!['company', 'admin'].includes(actorRole) && !isAmbassador) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only company, admin, or verified Campus Ambassador accounts can delete internship postings',
      });
    }

    const existing = await getInternshipById(req.params.id);

    // Company/Ambassador-level authorization: can only delete their own postings
    if (actorRole === 'company' || isAmbassador) {
      const isOwner =
        existing.postedBy && existing.postedBy.toString() === req.user.id.toString();

      if (!isOwner) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: You can only delete your own internship postings',
        });
      }
    }

    // Do not allow deleting an Open/Active posting through a bypass of the UI restriction
    if (existing.status === 'active') {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete an active internship posting. Please close the posting before deleting.',
      });
    }

    await deleteInternship(req.params.id);

    if (existing.posterImageFileId && (existing.postedBy || req.user?.id)) {
      await storageService.deleteSupersededFile({
        fileId: existing.posterImageFileId,
        userId: existing.postedBy?.toString() || req.user.id,
        context: 'internship_delete_poster_cleanup',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Internship posting removed successfully',
    });
  } catch (error) {
    next(error);
  }
};
