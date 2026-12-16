import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from './models/User.js';

const email = 'admin@showmyskills.xyphx.com';
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
if (!password || password.length < 16 || Buffer.byteLength(password) > 72) {
  throw new Error('Set ADMIN_BOOTSTRAP_PASSWORD to a unique password of 16–72 bytes.');
}
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required.');

try {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  if (await User.exists({ role: 'admin', email: { $ne: email } })) {
    throw new Error('Other administrators exist. Review them before enabling single-admin mode.');
  }
  const existing = await User.findOne({ email });
  if (existing && existing.role !== 'admin') throw new Error('The bootstrap email belongs to a non-admin account.');
  if (existing) {
    console.log('The production admin already exists.');
  } else {
    await User.create({
      name: 'ShowMySkills Admin', email, password: await bcrypt.hash(password, 12),
      role: 'admin', roleTag: null, emailVerified: true,
    });
    console.log('Created the production admin.');
  }
} finally {
  await mongoose.disconnect();
}
