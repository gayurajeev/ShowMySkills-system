import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { decide } from '../services/roleService.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !process.argv.includes('--confirm')) throw new Error('Usage: create-admin -- student@email --confirm');
try {
  await mongoose.connect(process.env.MONGODB_URI);
  const student = await User.findOne({ email });
  if (!student) throw new Error('Register and verify the Student first.');
  const result = await decide({ action:'bootstrap', userId:student._id, role:'admin' });
  console.log(result ? 'Admin access granted.' : 'Already an administrator.');
} finally {
  await mongoose.disconnect();
}
