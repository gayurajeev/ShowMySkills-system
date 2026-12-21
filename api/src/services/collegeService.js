import mongoose from 'mongoose';
import College from '../models/College.js';
import User from '../models/User.js';

export function normalizeCollegeName(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ');
}

export async function ensureCollegeInDatabase(rawName, rawShortName = '') {
  const cleanName = normalizeCollegeName(rawName);
  if (!cleanName || mongoose.connection.readyState !== 1) return null;
  const normalizedName = cleanName.toLowerCase();
  const cleanShortName = String(rawShortName || '').trim().toUpperCase().slice(0, 20);
  try {
    await College.updateOne(
      { normalizedName },
      {
        $setOnInsert: {
          name: cleanName,
          normalizedName,
          ...(cleanShortName ? { shortName: cleanShortName } : {}),
        },
      },
      { upsert: true }
    );
    return { name: cleanName, shortName: cleanShortName };
  } catch {
    return null;
  }
}

export async function listCollegesSorted() {
  const [savedColleges, userColleges] = await Promise.all([
    College.find({}).select('name shortName').lean(),
    User.distinct('college', { college: { $exists: true, $ne: '' } }),
  ]);

  const byNormalized = new Map();
  for (const entry of savedColleges) {
    const clean = normalizeCollegeName(entry?.name);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!byNormalized.has(key)) {
      byNormalized.set(key, {
        name: clean,
        shortName: String(entry?.shortName || '').trim(),
      });
    }
  }
  for (const raw of userColleges) {
    const clean = normalizeCollegeName(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!byNormalized.has(key)) {
      byNormalized.set(key, { name: clean, shortName: '' });
    }
  }

  return Array.from(byNormalized.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
}

export async function listCollegesForAdmin() {
  const [savedColleges, userCounts] = await Promise.all([
    College.find({}).select('name shortName').lean(),
    User.aggregate([
      { $match: { college: { $exists: true, $ne: '' } } },
      { $group: { _id: '$college', count: { $sum: 1 } } },
    ]),
  ]);

  const byNormalized = new Map();
  for (const entry of savedColleges) {
    const clean = normalizeCollegeName(entry?.name);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!byNormalized.has(key)) {
      byNormalized.set(key, {
        name: clean,
        shortName: String(entry?.shortName || '').trim(),
        studentCount: 0,
      });
    }
  }
  for (const row of userCounts) {
    const clean = normalizeCollegeName(row?._id);
    if (!clean) continue;
    const key = clean.toLowerCase();
    const existing = byNormalized.get(key);
    if (existing) {
      existing.studentCount += Number(row?.count || 0);
    } else {
      byNormalized.set(key, {
        name: clean,
        shortName: '',
        studentCount: Number(row?.count || 0),
      });
    }
  }

  return Array.from(byNormalized.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
}

export async function removeCollegeFromDatabase(rawName, rawMergeInto = '') {
  const cleanName = normalizeCollegeName(rawName);
  if (!cleanName) return { deleted: false, updatedUsers: 0 };

  const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped}$`, 'i');
  const mergeTarget = normalizeCollegeName(rawMergeInto);
  const nextCollegeValue = mergeTarget && mergeTarget.toLowerCase() !== cleanName.toLowerCase() ? mergeTarget : '';

  const [collegeDeleteResult, userUpdateResult] = await Promise.all([
    College.deleteMany({ normalizedName: cleanName.toLowerCase() }),
    User.updateMany({ college: pattern }, { $set: { college: nextCollegeValue } }),
  ]);

  if (nextCollegeValue) {
    await ensureCollegeInDatabase(nextCollegeValue);
  }

  return {
    deleted: Boolean(collegeDeleteResult?.deletedCount || userUpdateResult?.modifiedCount),
    deletedCollegeDocs: Number(collegeDeleteResult?.deletedCount || 0),
    updatedUsers: Number(userUpdateResult?.modifiedCount || 0),
  };
}

export async function renameCollegeInDatabase(rawOldName, rawNewName) {
  const oldName = normalizeCollegeName(rawOldName);
  const newName = normalizeCollegeName(rawNewName);
  if (!oldName || !newName) {
    return { updated: false, updatedUsers: 0 };
  }

  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped}$`, 'i');
  const oldNormalized = oldName.toLowerCase();
  const newNormalized = newName.toLowerCase();

  const [userUpdateResult, collegeProfileUpdateResult] = await Promise.all([
    User.updateMany({ college: pattern }, { $set: { college: newName } }),
    User.updateMany({ 'collegeProfile.collegeName': pattern }, { $set: { 'collegeProfile.collegeName': newName } }),
  ]);

  if (oldNormalized === newNormalized) {
    await College.updateOne(
      { normalizedName: oldNormalized },
      { $set: { name: newName, normalizedName: newNormalized } },
      { upsert: true }
    );
  } else {
    const existingTarget = await College.findOne({ normalizedName: newNormalized }).select('_id').lean();
    if (existingTarget) {
      await College.deleteMany({ normalizedName: oldNormalized });
    } else {
      await College.updateOne(
        { normalizedName: oldNormalized },
        { $set: { name: newName, normalizedName: newNormalized } },
        { upsert: true }
      );
    }
  }

  return {
    updated: true,
    updatedUsers:
      Number(userUpdateResult?.modifiedCount || 0) +
      Number(collegeProfileUpdateResult?.modifiedCount || 0),
  };
}
