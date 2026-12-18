import mongoose from 'mongoose';
import College from '../models/College.js';
import User from '../models/User.js';

export function normalizeCollegeName(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ');
}

export async function ensureCollegeInDatabase(rawName) {
  const cleanName = normalizeCollegeName(rawName);
  if (!cleanName || mongoose.connection.readyState !== 1) return null;
  const normalizedName = cleanName.toLowerCase();
  try {
    await College.updateOne(
      { normalizedName },
      { $setOnInsert: { name: cleanName, normalizedName } },
      { upsert: true }
    );
    return cleanName;
  } catch {
    return null;
  }
}

export async function listCollegesSorted() {
  const [savedColleges, userColleges] = await Promise.all([
    College.find({}).select('name').lean(),
    User.distinct('college', { college: { $exists: true, $ne: '' } }),
  ]);

  const byNormalized = new Map();
  for (const entry of savedColleges) {
    const clean = normalizeCollegeName(entry?.name);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!byNormalized.has(key)) byNormalized.set(key, clean);
  }
  for (const raw of userColleges) {
    const clean = normalizeCollegeName(raw);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!byNormalized.has(key)) byNormalized.set(key, clean);
  }

  return Array.from(byNormalized.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
}
