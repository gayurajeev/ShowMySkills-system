import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OAuth2Client } from 'google-auth-library';
import mongoose from 'mongoose';
import { userService } from '../src/services/userService.js';
import { User } from '../src/models/User.js';
import { emailService } from '../src/services/emailService.js';

test('Google sign-in verifies the audience, preserves roles and requires enabled 2FA', async (t) => {
  const email = 'google-identity-test@gmail.com';
  let code;
  process.env.BREVO_API_KEY = 'local-test';
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async ({ idToken, audience }) => {
    assert.match(audience, /\.apps\.googleusercontent\.com$/);
    if (idToken === 'invalid') throw new Error('Bad credential');
    return { getPayload: () => ({ email, sub: 'local-google-subject', email_verified: true, name: 'Google Test' }) };
  });
  t.mock.method(emailService, 'sendVerificationOtp', async (_email, sentCode) => { code = sentCode; });
  await mongoose.connect('mongodb://127.0.0.1:27017/showmyskills_google_test', { serverSelectionTimeoutMS: 5000 });
  try {
    const login = (fields = {}) => userService.authenticateWithGoogle({ idToken: 'valid', role: 'student', ...fields });
    await assert.rejects(login({ idToken: 'invalid' }), { statusCode: 401 });
    await assert.rejects(login({ role: 'admin' }), { statusCode: 403 });
    const account = await login();
    assert.ok(account.accessToken);
    assert.equal(account.googleSubject, undefined);
    assert.equal((await login()).id, account.id);
    await assert.rejects(login({ role: 'company' }), { statusCode: 403 });
    await User.updateOne({ _id: account.id }, { twoFactorEnabled: true, twoFactorConfirmedAt: new Date() });
    const challenge = await login();
    assert.equal(challenge.requiresTwoFactor, true);
    assert.equal(challenge.accessToken, undefined);
    assert.ok((await login({ challengeId: challenge.challengeId, code })).accessToken);
  } finally {
    await User.deleteOne({ email });
    await mongoose.disconnect();
  }
});
