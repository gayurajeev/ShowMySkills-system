import dotenv from 'dotenv';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import User from '../models/User.js';
import VerificationRequest from '../models/VerificationRequest.js';
import { storageService } from '../services/storageService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const COLLEGE_ID_DIR = path.resolve(__dirname, '../../uploads/college-ids');

const mimeFromExt = (filePath) => {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
};

const resolveLocalFile = (rawPath) => {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const cleaned = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned.startsWith('uploads/college-ids/')) return null;
  const fullPath = path.resolve(__dirname, '../../', cleaned);
  if (!fullPath.startsWith(`${COLLEGE_ID_DIR}${path.sep}`)) return null;
  return fullPath;
};

export async function migrateLegacyCollegeIdUploads({ deleteLocal = false } = {}) {
  if (!storageService.isConfigured()) {
    throw new Error('Centralized storage environment variables must be configured before migrating local ID files.');
  }

  const summary = {
    migratedRequests: 0,
    migratedUsers: 0,
    createdMissingRequests: 0,
    deletedLocalFiles: 0,
    skipped: 0,
  };

  const requestsToMigrate = await VerificationRequest.find({
    type: 'College ID Document',
    docFileId: { $in: ['', null] },
    docUrl: { $regex: /^\/?uploads\/college-ids\//i },
  });

  for (const request of requestsToMigrate) {
    const localPath = resolveLocalFile(request.docUrl);
    if (!localPath) {
      summary.skipped += 1;
      continue;
    }

    let buffer;
    try {
      buffer = await fs.readFile(localPath);
    } catch {
      summary.skipped += 1;
      continue;
    }

    const uploaded = await storageService.uploadFile({
      buffer,
      originalName: request.docName || path.basename(localPath),
      mimeType: request.docMimeType || mimeFromExt(localPath),
      userId: String(request.user),
    });

    if (deleteLocal) {
      const check = await storageService.downloadFile(uploaded.fileId);
      if (!check?.buffer?.length) {
        throw new Error(`Verification download failed for uploaded fileId ${uploaded.fileId}`);
      }
    }

    request.docFileId = uploaded.fileId;
    request.docUrl = '';
    request.storageProvider = 'centralized';
    request.docMimeType = uploaded.mimeType || mimeFromExt(localPath);
    request.docSizeBytes = uploaded.sizeBytes || buffer.length;
    await request.save();
    summary.migratedRequests += 1;

    await User.findByIdAndUpdate(request.user, {
      $set: {
        collegeIdDocumentFileId: uploaded.fileId,
        collegeIdDocument: null,
      },
    });

    if (deleteLocal) {
      await fs.unlink(localPath).catch(() => {});
      summary.deletedLocalFiles += 1;
    }
  }

  const usersWithLegacyDocs = await User.find({
    role: 'student',
    collegeIdDocument: { $regex: /^\/?uploads\/college-ids\//i },
  });

  for (const user of usersWithLegacyDocs) {
    let fileId = user.collegeIdDocumentFileId || '';
    const localPath = resolveLocalFile(user.collegeIdDocument);

    if (!fileId && localPath) {
      let buffer;
      try {
        buffer = await fs.readFile(localPath);
      } catch {
        summary.skipped += 1;
        continue;
      }

      const uploaded = await storageService.uploadFile({
        buffer,
        originalName: path.basename(localPath),
        mimeType: mimeFromExt(localPath),
        userId: String(user._id),
      });

      if (deleteLocal) {
        const check = await storageService.downloadFile(uploaded.fileId);
        if (!check?.buffer?.length) {
          throw new Error(`Verification download failed for uploaded fileId ${uploaded.fileId}`);
        }
      }

      fileId = uploaded.fileId;
      user.collegeIdDocumentFileId = fileId;
      user.collegeIdDocument = null;
      if (!user.collegeIdVerified && user.studentVerificationStatus === 'not_submitted') {
        user.studentVerificationStatus = 'pending';
      }
      await user.save();
      summary.migratedUsers += 1;

      if (deleteLocal) {
        await fs.unlink(localPath).catch(() => {});
        summary.deletedLocalFiles += 1;
      }
    }

    if (fileId) {
      const existingReq = await VerificationRequest.exists({
        user: user._id,
        type: 'College ID Document',
      });
      if (!existingReq) {
        await VerificationRequest.create({
          user: user._id,
          role: 'student',
          type: 'College ID Document',
          institution: user.college || '',
          department: user.branch || '',
          studentSuppliedGraduationYear: user.graduationYear ?? null,
          graduationYear: user.graduationYear ?? null,
          confirmedGraduationYear: user.collegeIdVerified ? user.graduationYear ?? null : null,
          docName: path.basename(localPath || 'College_ID_Document'),
          docMimeType: localPath ? mimeFromExt(localPath) : '',
          docUrl: '',
          docFileId: fileId,
          storageProvider: 'centralized',
          status: user.collegeIdVerified ? 'approved' : 'pending',
          auditHistory: [
            {
              action: 'submitted',
              actor: user._id,
              actorRole: 'student',
              previousStatus: 'not_submitted',
              nextStatus: user.collegeIdVerified ? 'approved' : 'pending',
              graduationYear: user.graduationYear ?? null,
              note: 'Linked during local college-ID migration.',
              timestamp: new Date(),
            },
          ],
        });
        summary.createdMissingRequests += 1;
      }
    }
  }

  return summary;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const deleteLocal = process.argv.includes('--delete-migrated-local');
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('MONGODB_URI is required to run migration.');
    process.exit(1);
  }
  await mongoose.connect(mongoUri);
  try {
    const result = await migrateLegacyCollegeIdUploads({ deleteLocal });
    console.log('College ID migration completed:', JSON.stringify(result));
  } finally {
    await mongoose.disconnect();
  }
}
