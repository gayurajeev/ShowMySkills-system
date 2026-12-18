import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { generateTokenPair } from '../src/services/sessions.js';
import app from '../src/app.js';
import User from '../src/models/User.js';
import { emailService } from '../src/services/emailService.js';

test('email 2FA requires a confirmed setup code and consumes each sign-in code once', async () => {
  process.env.JWT_SECRET = 'two-factor-local-test-only';
  process.env.BREVO_API_KEY = 'local-email-mock';
  await mongoose.connect(`mongodb://127.0.0.1:${Number(process.env.SMS_TEST_PORT) || 27017}/showmyskills_two_factor_test`, {
    serverSelectionTimeoutMS: 3000,
  });

  const userId = new mongoose.Types.ObjectId();
  const email = `factor-${userId}@example.invalid`;
  const password = 'Local-test-password';
  let deliveredCode;
  const originalSend = emailService.sendVerificationOtp;
  emailService.sendVerificationOtp = async (target, code) => {
    assert.equal(target, email);
    deliveredCode = code;
  };

  let server;
  try {
    const user = await User.create({ accountType:"company", roles:["company"],
      _id: userId, name: 'Two Factor Test', email, phone: '+10000000000',
      role: 'company', otpVerifiedPortals: ['company'], password: await bcrypt.hash(password, 4), emailVerified: true,
    });
    const token = (await generateTokenPair(user)).accessToken;
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api/auth`;
    const request = async (route, body) => {
      const response = await fetch(`${base}${route}`, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
      return { status: response.status, ...(await response.json()) };
    };

    const pending = await request('/two-factor', { enabled: true });
    assert.equal(pending.status, 200);
    assert.equal((await request('/two-factor')).data.twoFactorEnabled, false);
    const enabled = await request('/two-factor', {
      enabled: true, challengeId: pending.data.challengeId, code: deliveredCode,
    });
    assert.equal(enabled.data.twoFactorEnabled, true);
    const credentials = { email, password, role: 'company' };
    const login = await request('/login', credentials);
    assert.equal(login.data.requiresTwoFactor, true);
    assert.equal(login.data.accessToken, undefined);
    const proof = { ...credentials, challengeId: login.data.challengeId, code: deliveredCode };
    assert.equal((await request('/login', { ...proof, code: deliveredCode === '000000' ? '000001' : '000000' })).status, 400);
    assert.ok((await request('/login', proof)).data.accessToken);
    assert.equal((await request('/login', proof)).status, 400);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    emailService.sendVerificationOtp = originalSend;
    await mongoose.model('TwoFactorChallenge').deleteMany({ user: userId });
    await User.deleteOne({ _id: userId });
    await mongoose.disconnect();
  }
});
