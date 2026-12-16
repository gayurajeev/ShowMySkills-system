import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { emailService } from './emailService.js';

const challengeSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true },
  authVersion: Number,
  purpose: { type: String, enum: ['enable', 'disable', 'login', 'admin-login'], required: true },
  digest: { type: String, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
  attempts: { type: Number, default: 0 },
});
const Challenge = mongoose.model('TwoFactorChallenge', challengeSchema);

const challengeError = (message, statusCode) => Object.assign(new Error(message), { statusCode });

export async function issueTwoFactorChallenge(user, purpose) {
  if (!process.env.RESEND_API_KEY && !process.env.BREVO_API_KEY) {
    throw challengeError('Email verification is temporarily unavailable.', 503);
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const challenge = await Challenge.create({
    user: user._id, authVersion:user.authVersion,
    purpose,
    digest: await bcrypt.hash(code, 10),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  try {
    const sent = await emailService.sendVerificationOtp(user.email, code);
    if (sent?.success === false || sent?.simulated) throw new Error('Delivery failed');
  } catch {
    await Challenge.deleteOne({ _id: challenge._id });
    throw challengeError('The verification email could not be sent.', 503);
  }
  return { challengeId: String(challenge._id) };
}

export async function verifyTwoFactorChallenge(user, purpose, challengeId, code) {
  if (!/^[a-f\d]{24}$/i.test(String(challengeId)) || !/^\d{6}$/.test(String(code))) {
    throw challengeError('Enter a valid six-digit verification code.', 400);
  }
  const filter = { _id: challengeId, user: user._id, authVersion:user.authVersion, purpose, expiresAt: { $gt: new Date() } };
  const challenge = await Challenge.findOneAndUpdate(
    { ...filter, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
  );
  if (!challenge || !await bcrypt.compare(code, challenge.digest)) {
    throw challengeError('The verification code is invalid or expired.', 400);
  }
  if (!(await Challenge.deleteOne(filter)).deletedCount) {
    throw challengeError('The verification code is invalid or expired.', 400);
  }
}
