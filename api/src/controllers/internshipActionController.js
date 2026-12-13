import mongoose from 'mongoose';
import Internship from '../models/Internship.js';
import InternshipAction from '../models/InternshipAction.js';
import User from '../models/User.js';
import {
  STUDENT_ELIGIBILITY_USER_SELECT,
  buildRestrictedFeatureMessage,
  evaluateStudentEligibility,
} from '../utils/studentVerificationPolicy.js';

const STUDENT_ELIGIBILITY_SELECT = STUDENT_ELIGIBILITY_USER_SELECT;

export const updateInternshipAction = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action } = req.body;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid internship ID',
      });
    }

    const normalizedAction = action === 'skipped' ? 'rejected' : action;

    if (!['accepted', 'rejected', 'saved', 'unsaved'].includes(normalizedAction)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid action',
      });
    }

    const [internship, student, decisionCount] = await Promise.all([
      Internship.findOne({
        _id: id,
        status: 'active',
      }),
      User.findById(req.user.id).select(STUDENT_ELIGIBILITY_SELECT),
      InternshipAction.countDocuments({
        user: req.user.id,
        decision: { $in: ['accepted', 'rejected'] },
      }),
    ]);

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student account not found',
      });
    }

    if (!internship) {
      return res.status(404).json({
        success: false,
        message: 'Active internship not found',
      });
    }

    const eligibility = evaluateStudentEligibility(student, {
      pendingActionCount: decisionCount,
    });

    if (eligibility.graduationExpired) {
      return res.status(403).json({
        success: false,
        code: 'GRADUATION_EXPIRED',
        message: eligibility.blockMessage,
        data: { eligibility },
      });
    }

    const isDecisionAction = normalizedAction === 'accepted' || normalizedAction === 'rejected';
    const isSaveAction = normalizedAction === 'saved';

    if (isSaveAction && !eligibility.canSaveInternships) {
      return res.status(403).json({
        success: false,
        code: 'VERIFICATION_REQUIRED',
        message: eligibility.blockMessage,
        data: { eligibility },
      });
    }

    const nextEligibility = eligibility;

    const update = isDecisionAction
      ? { decision: normalizedAction }
      : { saved: normalizedAction === 'saved' };

    const result = await InternshipAction.findOneAndUpdate(
      { user: req.user.id, internship: id },
      {
        $set: update,
        $setOnInsert: { user: req.user.id, internship: id },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.json({
      success: true,
      message: 'Internship action updated',
      data: result,
      eligibility: nextEligibility,
    });
  } catch (error) {
    return next(error);
  }
};

export const getMyInternshipActions = async (req, res, next) => {
  try {
    const [actions, student] = await Promise.all([
      InternshipAction.find({
        user: req.user.id,
      })
        .populate('internship')
        .sort({ updatedAt: -1 }),
      User.findById(req.user.id).select(STUDENT_ELIGIBILITY_SELECT),
    ]);

    const decisionCount = actions.filter(
      (entry) => entry?.decision === 'accepted' || entry?.decision === 'rejected'
    ).length;

    const eligibility = student
      ? evaluateStudentEligibility(student, { pendingActionCount: decisionCount })
      : null;

    const wantsSavedOnly =
      req.query?.saved === 'true' ||
      req.query?.tab === 'saved' ||
      req.query?.view === 'saved';

    if (wantsSavedOnly && eligibility && !eligibility.canViewSavedInternships) {
      return res.status(403).json({
        success: false,
        code: eligibility.blockCode || 'VERIFICATION_REQUIRED',
        message: buildRestrictedFeatureMessage(eligibility, 'view saved internships'),
        eligibility,
      });
    }

    const sanitizedActions =
      eligibility && !eligibility.canViewSavedInternships
        ? actions
            .filter((entry) => entry?.decision === 'accepted' || entry?.decision === 'rejected')
            .map((entry) => {
              const plain = typeof entry.toObject === 'function' ? entry.toObject() : { ...entry };
              return { ...plain, saved: false };
            })
        : actions;

    return res.json({
      success: true,
      data: sanitizedActions,
      eligibility,
    });
  } catch (error) {
    return next(error);
  }
};
