import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';

const [, , rawEmail, rawPassword, ...nameParts] = process.argv;

if (!rawEmail || !rawPassword) {
  console.error('Usage: node src/scripts/createAdmin.js <email> <password> [name]');
  process.exit(1);
}

const email = String(rawEmail).trim().toLowerCase();
const password = String(rawPassword);
const name = nameParts.join(' ').trim() || 'ShowMySkills Admin';

if (!email.includes('@')) {
  console.error('Error: Please provide a valid email address.');
  process.exit(1);
}

if (password.length < 8) {
  console.error('Error: Password must be at least 8 characters long.');
  process.exit(1);
}

const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/showmyskills';

try {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
  const passwordHash = await bcrypt.hash(password, 10);

  const existing = await User.findOne({ email });
  if (existing) {
    existing.name = name;
    existing.password = passwordHash;
    existing.role = 'admin';
    existing.emailVerified = true;
    existing.isVerified = true;
    await existing.save();
    console.log(`Updated existing user as admin: ${email}`);
  } else {
    await User.create({
      name,
      email,
      password: passwordHash,
      role: 'admin',
      roleTag: 'Admin',
      emailVerified: true,
      isVerified: true,
    });
    console.log(`Created admin user: ${email}`);
  }
} catch (err) {
  console.error('Failed to create admin:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
