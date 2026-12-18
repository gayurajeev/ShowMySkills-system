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
