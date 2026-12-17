import Application from '../models/Application.js';
import Internship from '../models/Internship.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import mongoose from 'mongoose';
import { emailService } from '../services/emailService.js';
import {
  normalizeAndValidateOptionalUrl,
  validateAndSnapshotSubmission,
  validateStudentResumeAccess,
} from '../utils/applicationQuestions.js';
import { evaluateStudentApplicationGate } from '../utils/studentVerificationPolicy.js';
import { isInternshipDeadlinePassed } from '../utils/internshipDeadline.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const applicationController = {
  // Student applies to an internship
  apply: async (req, res, next) => {
    try {
      if (req.user?.role && req.user.role !== 'student') {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only student accounts can apply to internships.',
        });
      }

      const studentId = req.user.id;
      const { internshipId, notes = '', basicDetails: rawBasicDetails, answers } = req.body;

      if (!internshipId) {
        return res.status(400).json({ success: false, message: 'internshipId is required' });
      }

      const [internship, student] = await Promise.all([
        Internship.findById(internshipId),
        User.findById(studentId),
      ]);

      if (!internship) {
        return res.status(404).json({ success: false, message: 'Internship not found' });
      }

      if (!student) {
        return res.status(404).json({ success: false, message: 'Student account not found' });
      }

      if (student.role && student.role !== 'student') {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only student accounts can apply to internships.',
        });
      }

      const gate = evaluateStudentApplicationGate(student);
      if (!gate.canApply) {
        return res.status(403).json({
          success: false,
          code: gate.code || 'VERIFICATION_REQUIRED',
          message: gate.message,
          data: {
            eligibility: gate.eligibility,
            requirements: gate.requirements,
          },
        });
      }

      const deadlinePassed = isInternshipDeadlinePassed(internship);
      if ((internship.status && internship.status !== 'active') || deadlinePassed) {
        const expiredOnly = deadlinePassed && (!internship.status || internship.status === 'active');
        return res.status(400).json({
          success: false,
          code: expiredOnly ? 'DEADLINE_EXPIRED' : 'POSTING_CLOSED',
          message: expiredOnly
            ? 'Applications for this internship closed after the application end date.'
            : 'This internship posting is closed and no longer accepting applications.',
        });
      }

      const existing = await Application.findOne({
        internship: internshipId,
        student: studentId,
      });

      if (existing) {
        return res.status(409).json({
          success: false,
          message: 'You have already submitted an application for this role.',
        });
      }

      // Validate basic details if explicitly submitted via portal (do NOT mutate student profile)
      const hasExplicitBasic =
        rawBasicDetails && typeof rawBasicDetails === 'object' && !Array.isArray(rawBasicDetails);

      const submittedName = hasExplicitBasic
        ? String(rawBasicDetails.name || '').trim()
        : String(student.name || '').trim();
      const submittedCollege = hasExplicitBasic
        ? String(rawBasicDetails.college || '').trim()
        : String(student.college || '').trim();
      const submittedEmail = hasExplicitBasic
        ? String(rawBasicDetails.email || '').trim().toLowerCase()
        : String(student.email || '').trim().toLowerCase();

      let githubResult = { isValid: true, value: undefined };
      let linkedinResult = { isValid: true, value: undefined };
      let portfolioResult = { isValid: true, value: undefined };

      if (hasExplicitBasic) {
        if (!submittedName) {
          return res.status(400).json({ success: false, message: 'Full name is required' });
        }
        if (!submittedCollege) {
          return res.status(400).json({ success: false, message: 'College name is required' });
        }
        if (!EMAIL_PATTERN.test(submittedEmail)) {
          return res.status(400).json({ success: false, message: 'A valid email address is required' });
        }

        githubResult = normalizeAndValidateOptionalUrl(rawBasicDetails.githubUrl, 'GitHub URL');
        if (!githubResult.isValid) {
          return res.status(400).json({ success: false, message: githubResult.error });
        }
        linkedinResult = normalizeAndValidateOptionalUrl(rawBasicDetails.linkedinUrl, 'LinkedIn URL');
        if (!linkedinResult.isValid) {
          return res.status(400).json({ success: false, message: linkedinResult.error });
        }
        portfolioResult = normalizeAndValidateOptionalUrl(rawBasicDetails.portfolioUrl, 'Portfolio URL');
        if (!portfolioResult.isValid) {
          return res.status(400).json({ success: false, message: portfolioResult.error });
        }
      } else {
        githubResult = normalizeAndValidateOptionalUrl(student.githubUrl || student.github, 'GitHub URL');
        linkedinResult = normalizeAndValidateOptionalUrl(student.linkedinUrl || student.linkedin, 'LinkedIn URL');
        portfolioResult = normalizeAndValidateOptionalUrl(student.portfolioUrl, 'Portfolio URL');
      }

      let validatedResumeUrl = '';
      try {
        const candidateResumeInput =
          hasExplicitBasic && rawBasicDetails.resumeUrl !== undefined
            ? rawBasicDetails.resumeUrl
            : student.resumeUrl || '';
        validatedResumeUrl = validateStudentResumeAccess(student, candidateResumeInput);
      } catch (resumeErr) {
        return res.status(resumeErr.statusCode || 400).json({
          success: false,
          message: resumeErr.message,
        });
      }

      if (hasExplicitBasic && !validatedResumeUrl) {
        return res.status(400).json({
          success: false,
          message: 'Please select or upload a PDF resume to apply.',
        });
      }

      const submittedResumeName =
        (hasExplicitBasic && String(rawBasicDetails.resumeName || '').trim()) ||
        (validatedResumeUrl ? validatedResumeUrl.split('/').pop() : '');

      let submissionQuestions;
      try {
        submissionQuestions = validateAndSnapshotSubmission(
          internship.applicationQuestions || [],
          answers
        );
      } catch (qErr) {
        return res.status(qErr.statusCode || 400).json({
          success: false,
          message: qErr.message,
        });
      }

      const basicDetails = {
        name: submittedName,
        college: submittedCollege,
        email: submittedEmail,
        resumeUrl: validatedResumeUrl,
        resumeName: submittedResumeName,
      };

      if (githubResult.value) basicDetails.githubUrl = githubResult.value;
      if (linkedinResult.value) basicDetails.linkedinUrl = linkedinResult.value;
      if (portfolioResult.value) basicDetails.portfolioUrl = portfolioResult.value;

      const candidateSnapshot = {
        name: submittedName,
        email: submittedEmail,
        phone: student.privacyPreferences?.showPhoneNumber === false ? '' : (student.phone || ''),
        college: submittedCollege,
        department: student.branch || student.course || '',
        score: student.reputationScore ?? 0,
        avatar: student.profileIcon || null,
        skills: student.skills?.map((s) => s.name) || student.primarySkills || [],
        portfolioUrl: portfolioResult.value || '',
        resumeUrl: validatedResumeUrl,
        resumeFileId: validatedResumeUrl === student.resumeUrl ? student.resumeFileId :
          student.applicationResumes?.find(entry => entry.url === validatedResumeUrl)?.fileId,
      };
      if (githubResult.value) candidateSnapshot.githubUrl = githubResult.value;
      if (linkedinResult.value) candidateSnapshot.linkedinUrl = linkedinResult.value;

      const application = await Application.create({
        internship: internshipId,
        student: studentId,
        company: internship.postedBy,
        roleTitle: internship.role,
        companyName: internship.company,
        candidateSnapshot,
        basicDetails,
        questionSnapshots: submissionQuestions.questionSnapshots,
        answers: submissionQuestions.answers,
        notes: typeof notes === 'string' ? notes.trim() : '',
        status: 'applied',
      });

      // Increment applicants count on internship
      await Internship.findByIdAndUpdate(internshipId, { $inc: { applicantsCount: 1 } });

      res.status(201).json({
        success: true,
        message: 'Application submitted successfully',
        data: application,
      });
    } catch (error) {
      next(error);
    }
  },

  // Student gets their submitted applications
  getMyApplications: async (req, res, next) => {
    try {
      if (req.user.role !== 'student') {
        return res.status(403).json({ success: false, message: 'Student access is required.' });
      }
      const studentId = req.user.id;
      const applications = await Application.find({ student: studentId })
        .populate('internship')
        .sort({ createdAt: -1 });

      res.json({
        success: true,
        data: applications,
      });
    } catch (error) {
      next(error);
    }
  },

  // Company gets applications submitted for their postings
  getCompanyApplications: async (req, res, next) => {
    try {
      if (!['company', 'admin'].includes(req.user.role)) {
        return res.status(403).json({ success: false, message: 'Company access is required.' });
      }
      const { status, search, role } = req.query;
      const filter = {};

      if (req.user.role === 'company') {
        filter.company = req.user.id;
      }

      if (status && status !== 'all') {
        filter.status = status;
      }

      if (role) {
        filter.roleTitle = new RegExp(role, 'i');
      }

      if (search) {
        const regex = new RegExp(search, 'i');
        filter.$or = [
          { 'candidateSnapshot.name': regex },
          { 'candidateSnapshot.college': regex },
          { roleTitle: regex },
          { 'candidateSnapshot.skills': regex },
        ];
      }

      const applications = await Application.find(filter)
        .populate('internship')
        .populate('student', 'name email phone headline location profileIcon college course branch graduationYear skills primarySkills projects certifications achievements portfolioUrl githubUrl linkedinUrl reputationScore privacyPreferences')
        .sort({ createdAt: -1 });

      const safeApplications = applications.map((application) => {
        const data = typeof application.toObject === 'function' ? application.toObject() : { ...application };
        const snapshot = data.candidateSnapshot || {};
        if (data.student?.privacyPreferences?.showPhoneNumber === false) {
          data.student.phone = '';
          snapshot.phone = '';
        }
        snapshot.resumeAvailable = Boolean(snapshot.resumeUrl);
        delete snapshot.resumeUrl;
        delete snapshot.resumeFileId;
        data.candidateSnapshot = snapshot;
        return data;
      });

      res.json({
        success: true,
        data: safeApplications,
      });
    } catch (error) {
      next(error);
    }
  },

  // Recruiter or Admin updates candidate status & notes
  updateStatus: async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status, notes, interviewDate } = req.body;

      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: 'Invalid application ID' });
      }

      if (!['company', 'admin'].includes(req.user.role)) {
        return res.status(403).json({
          success: false,
          message: 'Only the associated company or an admin can update application status',
        });
      }

      const application = await Application.findById(id);
      if (!application) {
        return res.status(404).json({ success: false, message: 'Application not found' });
      }
      if (
        req.user.role === 'company' &&
        String(application.company) !== String(req.user.id)
      ) {
        return res.status(404).json({ success: false, message: 'Application not found' });
      }

      const previousStatus = application.status;

      if (status) application.status = status;
      if (notes !== undefined) application.notes = notes;
      if (interviewDate) application.interviewDate = new Date(interviewDate);
      await application.save();

      if (status && status !== previousStatus) {
        const readableStatus = application.status.replaceAll('_', ' ');
        await Notification.create({
          user: application.student,
          title: 'Application status updated',
          desc: `${application.companyName} updated your application for ${application.roleTitle} to ${readableStatus}.`,
          type: 'application',
          link: '/student/applications',
        });

        const approvedStatuses = ['accepted', 'hired', 'approved'];
        const isApprovedTransition =
          approvedStatuses.includes(application.status) &&
          !approvedStatuses.includes(previousStatus);
        const isRejectedTransition =
          application.status === 'rejected' && previousStatus !== 'rejected';

        if (isApprovedTransition || isRejectedTransition) {
          let studentEmail = application.candidateSnapshot?.email || application.basicDetails?.email || '';
          let studentName = application.candidateSnapshot?.name || application.basicDetails?.name || 'Student';

          if ((!studentEmail || !studentName) && application.student && (mongoose.connection.readyState === 1 || User.findById !== mongoose.Model.findById)) {
            try {
              const studentDoc = await User.findById(application.student).select('name email');
              if (studentDoc) {
                studentEmail = studentEmail || studentDoc.email || '';
                studentName = studentName || studentDoc.name || 'Student';
              }
            } catch (lookupErr) {
              console.warn('Student lookup for application email skipped:', lookupErr.message);
            }
          }

          if (studentEmail) {
            if (isApprovedTransition) {
              await emailService.sendInternshipApproved({
                to: studentEmail,
                studentName,
                companyName: application.companyName,
                position: application.roleTitle,
                status: 'Approved',
                applicationId: application._id,
                idempotencyKey: `internship-approved:${application._id}:${application.status}`,
              });
            } else if (isRejectedTransition) {
              await emailService.sendInternshipRejected({
                to: studentEmail,
                studentName,
                companyName: application.companyName,
                position: application.roleTitle,
                status: 'Rejected',
                rejectionReason: req.body?.rejectionReason || notes || '',
                applicationId: application._id,
                idempotencyKey: `internship-rejected:${application._id}:${previousStatus}`,
              });
            }
          }
        }
      }

      const safeApplication = typeof application.toObject === 'function' ? application.toObject() : { ...application };
      if (safeApplication.candidateSnapshot) {
        safeApplication.candidateSnapshot.resumeAvailable = Boolean(safeApplication.candidateSnapshot.resumeUrl);
        delete safeApplication.candidateSnapshot.resumeUrl;
        delete safeApplication.candidateSnapshot.resumeFileId;
      }

      res.json({
        success: true,
        message: `Candidate status updated to ${application.status}`,
        data: safeApplication,
      });
    } catch (error) {
      next(error);
    }
  },
};
