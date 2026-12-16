import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import VerificationRequest from '../models/VerificationRequest.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { storageService } from '../services/storageService.js';
import { extractAndValidateStudentIdUploads } from '../services/uploadService.js';
import {
  canResubmitStudentVerification,
  evaluateStudentEligibility,
  normalizeStudentVerificationStatus,
  parseGraduationYear,
} from '../utils/studentVerificationPolicy.js';
import { sanitizeVerificationRequest } from '../utils/verificationSerializer.js';

const LEGACY_COLLEGE_ID_ROOT = path.resolve(process.cwd(), 'uploads', 'college-ids');

const resolveLegacyDocumentPath = (rawDocUrl) => {
  if (!rawDocUrl || typeof rawDocUrl !== 'string') return null;
  const trimmed = rawDocUrl.trim();
  const normalized = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized.startsWith('uploads/college-ids/')) return null;

  const candidate = path.resolve(process.cwd(), normalized);
  if (!candidate.startsWith(`${LEGACY_COLLEGE_ID_ROOT}${path.sep}`)) return null;
  return candidate;
};

const safeDownloadFileName = (rawName = 'student-id') =>
  String(rawName || 'student-id')
    .replace(/["\\\r\n]/g, '_')
    .trim() || 'student-id';

export const verificationController = {
  // Student/company submits or resubmits verification request
  submit: async (req, res, next) => {
    const uploadedRecords = [];
    const userId = req.user?.id;

    try {
      const { type, institution, department, notes, graduationYear, collegeIdCode, rollNumber } =
        req.body || {};

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      const requestType = type || 'College ID Document';
      const existingLatest = await VerificationRequest.findOne({
        user: userId,
        type: requestType,
      }).sort({ createdAt: -1 });

      const currentStatus =
        user.role === 'student'
          ? normalizeStudentVerificationStatus(user, existingLatest)
          : existingLatest?.status || 'not_submitted';

      if (user.role === 'student' && !canResubmitStudentVerification(currentStatus, existingLatest)) {
        const message =
          currentStatus === 'approved'
            ? 'Your student identity is already verified.'
            : 'A verification request is already pending review. You can resubmit if an administrator places it on hold or requests changes.';
        return res.status(409).json({ success: false, message });
      }

      if (graduationYear !== undefined && graduationYear !== null && String(graduationYear).trim() !== '') {
        const parsedInputYear = parseGraduationYear(graduationYear);
        if (parsedInputYear === null) {
          return res.status(400).json({
            success: false,
            message: 'Enter a valid four-digit graduation year.',
          });
        }
        if (user.graduationYearVerified && Number(user.graduationYear) !== parsedInputYear) {
          return res.status(403).json({
            success: false,
            message: 'Verified graduation year cannot be changed.',
          });
        }
      }

      const suppliedYear = parseGraduationYear(graduationYear) ?? parseGraduationYear(user.graduationYear);

      const uploadCheck = extractAndValidateStudentIdUploads(req);
      if (!uploadCheck.valid) {
        return res.status(uploadCheck.statusCode || 400).json({
          success: false,
          message: uploadCheck.message,
        });
      }

      for (let idx = 0; idx < uploadCheck.items.length; idx += 1) {
        const item = uploadCheck.items[idx];
        const uploaded = await storageService.uploadFile({
          buffer: item.file.buffer,
          originalName: item.file.originalname || `student-id-${item.side}-${Date.now()}`,
          mimeType: item.file.mimetype,
          userId: String(userId),
        });
        uploadedRecords.push({
          side: item.side,
          label: item.label,
          docName: uploaded?.originalName || item.file.originalname || `Student_ID_${idx + 1}`,
          docMimeType: uploaded?.mimeType || item.file.mimetype || '',
          docSizeBytes: Number(uploaded?.sizeBytes || item.file.size || 0),
          docUrl: '',
          docFileId: uploaded?.fileId || '',
          storageProvider: uploaded?.fileId ? 'centralized' : '',
        });
      }

      let storedDocuments = uploadedRecords;
      if (storedDocuments.length === 0) {
        if (Array.isArray(existingLatest?.documents) && existingLatest.documents.length > 0) {
          storedDocuments = existingLatest.documents.map((doc) => ({
            side: doc.side || 'document',
            label: doc.label || '',
            docName: doc.docName || 'Student_ID_Card',
            docMimeType: doc.docMimeType || '',
            docSizeBytes: Number(doc.docSizeBytes || 0),
            docUrl: doc.docUrl || '',
            docFileId: doc.docFileId || '',
            storageProvider: doc.storageProvider || (doc.docFileId ? 'centralized' : ''),
          }));
        } else {
          const retainedFileId = existingLatest?.docFileId || user.collegeIdDocumentFileId || '';
          const retainedUrl = existingLatest?.docUrl || '';
          if (retainedFileId || retainedUrl) {
            const retainedMime = existingLatest?.docMimeType || '';
            const retainedSide = retainedMime === 'application/pdf' ? 'combined' : 'front';
            storedDocuments = [
              {
                side: retainedSide,
                label: retainedSide === 'combined' ? 'Front & Back (PDF)' : 'Front',
                docName: existingLatest?.docName || req.body?.docName || 'Student_ID_Card',
                docMimeType: retainedMime,
                docSizeBytes: Number(existingLatest?.docSizeBytes || 0),
                docUrl: retainedUrl,
                docFileId: retainedFileId,
                storageProvider:
                  existingLatest?.storageProvider || (retainedFileId ? 'centralized' : ''),
              },
            ];
          }
        }
      }

      const primaryDoc = storedDocuments[0] || null;
      const docFileId = primaryDoc?.docFileId || '';
      const docName =
        primaryDoc?.docName || req.body?.docName || existingLatest?.docName || 'Student_ID_Card';
      const docMimeType = primaryDoc?.docMimeType || existingLatest?.docMimeType || '';
      const docSizeBytes = primaryDoc?.docSizeBytes || existingLatest?.docSizeBytes || 0;
      const storageProvider = primaryDoc?.storageProvider || (docFileId ? 'centralized' : '');

      if (
        requestType === 'College ID Document' &&
        !docFileId &&
        !existingLatest?.docUrl &&
        !storedDocuments.some((doc) => doc.docFileId || doc.docUrl)
      ) {
        return res.status(400).json({
          success: false,
          message: 'Please attach a photo or PDF scan of your student ID card.',
        });
      }

      const isResubmission = Boolean(existingLatest);
      const nextNotes = typeof notes === 'string' ? notes.trim() : '';
      const rawCollegeIdCode =
        typeof collegeIdCode === 'string'
          ? collegeIdCode
          : typeof rollNumber === 'string'
          ? rollNumber
          : '';
      const cleanCollegeIdCode = rawCollegeIdCode.trim().slice(0, 80);

      const request = await VerificationRequest.create({
        user: userId,
        role: user.role,
        type: requestType,
        institution: (typeof institution === 'string' && institution.trim()) || user.college || '',
        department: (typeof department === 'string' && department.trim()) || user.branch || '',
        collegeIdCode: cleanCollegeIdCode,
        studentSuppliedGraduationYear: suppliedYear,
        graduationYear: suppliedYear,
        docName,
        docMimeType,
        docSizeBytes,
        docUrl: '',
        docFileId,
        storageProvider,
        documents: storedDocuments,
        notes: nextNotes,
        status: 'pending',
        changesRequested: false,
        auditHistory: [
          {
            action: isResubmission ? 'resubmitted' : 'submitted',
            actor: userId,
            actorRole: user.role,
            previousStatus: currentStatus,
            nextStatus: 'pending',
            graduationYear: suppliedYear,
            note:
              nextNotes ||
              (isResubmission
                ? 'Student resubmitted verification request'
                : 'Student submitted verification request'),
            timestamp: new Date(),
          },
        ],
      });

      if (user.role === 'student') {
        const userUpdates = {
          studentVerificationStatus: 'pending',
          collegeIdVerified: false,
        };
        if (uploadedRecords.length > 0 && primaryDoc?.docFileId) {
          userUpdates.collegeIdDocumentFileId = primaryDoc.docFileId;
          userUpdates.collegeIdDocument = null;
        }
        if (institution && typeof institution === 'string' && institution.trim()) {
          userUpdates.college = institution.trim();
        }
        if (department && typeof department === 'string' && department.trim()) {
          userUpdates.branch = department.trim();
        }
        if (cleanCollegeIdCode) {
          userUpdates.collegeId = cleanCollegeIdCode;
        }
        if (!user.graduationYearVerified && suppliedYear !== null) {
          userUpdates.graduationYear = suppliedYear;
        }
        await User.findByIdAndUpdate(userId, { $set: userUpdates });
      }

      return res.status(201).json({
        success: true,
        message: 'Verification request submitted for admin review.',
        data: sanitizeVerificationRequest(request, { viewerRole: user.role }),
      });
    } catch (error) {
      if (uploadedRecords.length > 0) {
        await Promise.all(
          uploadedRecords
            .filter((record) => record.docFileId)
            .map((record) =>
              storageService.compensateFailedDbUpdate({
                fileId: record.docFileId,
                userId: String(userId || ''),
                context: 'verification_submit',
              })
            )
        );
      }
      return next(error);
    }
  },

  // Get current user's verification status, latest request, and eligibility summary
  getMyStatus: async (req, res, next) => {
    try {
      const userId = req.user.id;
      const canQueryNotifications =
        mongoose.connection?.readyState === 1 ||
        Notification.findOne !== mongoose.Model.findOne;

      const [user, requests, latestVerificationNotif] = await Promise.all([
        User.findById(userId),
        VerificationRequest.find({ user: userId }).sort({ createdAt: -1 }),
        canQueryNotifications
          ? Notification.findOne({ user: userId, type: 'verification' })
              .sort({ createdAt: -1 })
              .catch(() => null)
          : Promise.resolve(null),
      ]);

      const latestCollegeIdRequest =
        requests.find((r) => r.type === 'College ID Document') || requests[0] || null;
      const status = normalizeStudentVerificationStatus(user, latestCollegeIdRequest);
      const canResubmit = canResubmitStudentVerification(status, latestCollegeIdRequest);
      const eligibility = evaluateStudentEligibility(user, {
        latestRequest: latestCollegeIdRequest,
      });

      const sanitizedLatest = latestCollegeIdRequest
        ? sanitizeVerificationRequest(latestCollegeIdRequest, { viewerRole: user?.role })
        : null;

      if (sanitizedLatest && !sanitizedLatest.latestAdminMessage && latestVerificationNotif?.desc) {
        const notifText = String(latestVerificationNotif.desc).trim();
        const notifTime = latestVerificationNotif.createdAt
          ? new Date(latestVerificationNotif.createdAt).getTime()
          : 0;
        const reqTime = latestCollegeIdRequest?.createdAt
          ? new Date(latestCollegeIdRequest.createdAt).getTime()
          : 0;
        if (notifText && (!notifTime || !reqTime || notifTime >= reqTime)) {
          sanitizedLatest.latestAdminMessage = {
            message: notifText,
            timestamp: latestVerificationNotif.createdAt || null,
          };
        }
      }

      const collegeIdDisplayStatus =
        status === 'approved'
          ? 'Completed'
          : status === 'pending'
          ? 'In Review'
          : status === 'on_hold'
          ? 'On Hold'
          : status === 'rejected'
          ? 'Rejected'
          : 'Pending';

      const items = [
        {
          title: 'Email Verification',
          description: 'Verify your university or personal email address using OTP.',
          status: user?.emailVerified ? 'Completed' : 'Pending',
        },
        {
          title: 'Phone Verification',
          description: 'Verify your phone number.',
          status: user?.phone ? 'Completed' : 'Pending',
        },
        {
          title: 'College ID Verification',
          description: 'Upload your student ID card or official university enrollment document.',
          status: collegeIdDisplayStatus,
        },
      ];

      return res.json({
        success: true,
        data: {
          status,
          canResubmit,
          eligibility,
          latestAdminMessage: sanitizedLatest?.latestAdminMessage || null,
          latestRequest: sanitizedLatest,
          items,
          requests: requests.map((item) =>
            sanitizeVerificationRequest(item, { viewerRole: user?.role })
          ),
        },
      });
    } catch (error) {
      return next(error);
    }
  },

  // Stream private verification document only to the owner student or an authorized admin
  getDocument: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: 'Invalid verification ID' });
      }

      const request = await VerificationRequest.findById(id).select(
        'user docFileId docUrl docName docMimeType documents'
      );
      if (!request) {
        return res.status(404).json({ success: false, message: 'Verification request not found' });
      }

      const actorRole = String(req.user?.role || '').trim().toLowerCase();
      const isOwner = String(request.user) === String(req.user?.id);
      const isAdmin = actorRole === 'admin';

      if (!isOwner && !isAdmin) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only the document owner or an administrator may access ID documents.',
        });
      }

      const rawDocs = Array.isArray(request.documents) ? request.documents : [];
      const rawIndex = req.query?.index;
      const requestedSide = typeof req.query?.side === 'string' ? req.query.side.trim().toLowerCase() : '';
      let targetDoc = null;

      if (rawDocs.length > 0) {
        if (rawIndex !== undefined && rawIndex !== null && String(rawIndex).trim() !== '') {
          const parsedIdx = Number(rawIndex);
          if (!Number.isInteger(parsedIdx) || parsedIdx < 0 || parsedIdx >= rawDocs.length) {
            return res.status(404).json({
              success: false,
              message: 'Verification document index not found.',
            });
          }
          targetDoc = rawDocs[parsedIdx];
        } else if (requestedSide) {
          targetDoc = rawDocs.find(
            (entry) => String(entry?.side || '').toLowerCase() === requestedSide
          );
          if (!targetDoc) {
            return res.status(404).json({
              success: false,
              message: `Verification document side '${requestedSide}' not found.`,
            });
          }
        } else {
          targetDoc = rawDocs[0];
        }
      } else {
        if (rawIndex !== undefined && rawIndex !== null && String(rawIndex).trim() !== '') {
          const parsedIdx = Number(rawIndex);
          if (!Number.isInteger(parsedIdx) || parsedIdx !== 0) {
            return res.status(404).json({
              success: false,
              message: 'Verification document index not found.',
            });
          }
        }
        targetDoc = {
          docFileId: request.docFileId || '',
          docUrl: request.docUrl || '',
          docName: request.docName || '',
          docMimeType: request.docMimeType || '',
        };
      }

      if (targetDoc?.docFileId) {
        const downloaded = await storageService.downloadFile(targetDoc.docFileId);
        const filename = safeDownloadFileName(targetDoc.docName || downloaded.fileName);
        res.setHeader(
          'Content-Type',
          targetDoc.docMimeType || downloaded.mimeType || 'application/octet-stream'
        );
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(downloaded.buffer);
      }

      const legacyPath = resolveLegacyDocumentPath(targetDoc?.docUrl);
      if (legacyPath) {
        const buffer = await fs.readFile(legacyPath);
        const ext = path.extname(legacyPath).toLowerCase();
        const fallbackMime =
          ext === '.pdf'
            ? 'application/pdf'
            : ext === '.png'
            ? 'image/png'
            : ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';
        const filename = safeDownloadFileName(targetDoc.docName || path.basename(legacyPath));
        res.setHeader('Content-Type', targetDoc.docMimeType || fallbackMime);
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(buffer);
      }

      return res.status(404).json({
        success: false,
        message: 'Verification document file is not available in private storage.',
      });
    } catch (error) {
      return next(error);
    }
  },

  // Retention-only permanent cleanup by admin; removes ID storage files only if unreferenced elsewhere
  permanentDelete: async (req, res, next) => {
    try {
      if (String(req.user?.role || '').toLowerCase() !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Admin privileges required for retention deletion.',
        });
      }

      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, message: 'Invalid verification ID' });
      }

      const request = await VerificationRequest.findById(id);
      if (!request) {
        return res.status(404).json({ success: false, message: 'Verification request not found' });
      }

      if (!['rejected', 'approved'].includes(request.status)) {
        return res.status(409).json({
          success: false,
          message: 'Active or held verification requests cannot be permanently deleted.',
        });
      }

      const fileIds = Array.from(
        new Set(
          [
            request.docFileId,
            ...(Array.isArray(request.documents)
              ? request.documents.map((doc) => doc?.docFileId)
              : []),
          ].filter(Boolean)
        )
      );
      const ownerId = request.user ? String(request.user) : '';
      await VerificationRequest.deleteOne({ _id: request._id });

      const deletedFileIds = [];
      if (fileIds.length > 0 && storageService.isConfigured()) {
        for (const fileId of fileIds) {
          const [otherRequestRef, userRef] = await Promise.all([
            VerificationRequest.exists({
              $or: [{ docFileId: fileId }, { 'documents.docFileId': fileId }],
            }),
            ownerId ? User.exists({ _id: ownerId, collegeIdDocumentFileId: fileId }) : null,
          ]);

          if (!otherRequestRef) {
            if (userRef) {
              await User.findByIdAndUpdate(ownerId, {
                $set: { collegeIdDocumentFileId: null, collegeIdDocument: null },
              });
            }
            await storageService.deleteSupersededFile({
              fileId,
              userId: ownerId || String(req.user.id),
              context: 'verification_retention_delete',
            });
            deletedFileIds.push(fileId);
          }
        }
      }

      return res.json({
        success: true,
        message: 'Verification record deleted under retention policy.',
        data: {
          deletedId: id,
          fileDeleted: deletedFileIds.length > 0,
          deletedFileIds,
        },
      });
    } catch (error) {
      return next(error);
    }
  },
};
