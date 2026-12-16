import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from '../src/models/User.js';
import { OtpVerification } from '../src/models/OtpVerification.js';
import CampusAmbassadorRequest from '../src/models/CampusAmbassadorRequest.js';
import LaunchpadItem from '../src/models/LaunchpadItem.js';
import { userService } from '../src/services/userService.js';
import { ambassadorController } from '../src/controllers/ambassadorController.js';
import { launchpadController } from '../src/controllers/launchpadController.js';
import { emailService } from '../src/services/emailService.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

test('Campus Ambassador workflow: company email OTP -> student request -> admin approval -> dual login -> full Launchpad CRUD', async (t) => {
  const studentEmail = 'ambassador-student-test@example.com';
  const companyEmail = 'ambassador-rep@xyphx.com';
  const adminEmail = 'ambassador-admin-test@example.com';
  let capturedOtp = '';

  t.mock.method(emailService, 'sendVerificationOtp', async (_to, otp) => {
    capturedOtp = otp;
    return { success: true };
  });

  await mongoose.connect('mongodb://127.0.0.1:27017/showmyskills_ambassador_test', {
    serverSelectionTimeoutMS: 5000,
  });

  try {
    await Promise.all([
      User.deleteMany({ email: { $in: [studentEmail, adminEmail] } }),
      OtpVerification.deleteMany({ target: companyEmail }),
      CampusAmbassadorRequest.deleteMany({ companyEmail }),
      LaunchpadItem.deleteMany({ company: 'TestAmbassadorCo' }),
    ]);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const student = await User.create({
      name: 'Test Student',
      email: studentEmail,
      password: passwordHash,
      role: 'student',
      emailVerified: true,
    });
    const admin = await User.create({
      name: 'Test Admin',
      email: adminEmail,
      password: passwordHash,
      role: 'admin',
      emailVerified: true,
    });

    // 1. Unapproved student cannot log in as ambassador
    await assert.rejects(
      userService.authenticate(studentEmail, 'Password123!', 'ambassador'),
      { statusCode: 403 }
    );

    // 2. Request without verified company email OTP fails
    const unverifiedReqRes = createMockRes();
    await ambassadorController.submitRequest(
      {
        headers: {},
        body: {
          studentEmail,
          password: 'Password123!',
          companyName: 'XyphX',
          companyEmail,
        },
      },
      unverifiedReqRes,
      (err) => { throw err; }
    );
    assert.equal(unverifiedReqRes.statusCode, 400);

    // 3. Send & verify company email OTP
    const sendOtpRes = createMockRes();
    await ambassadorController.sendCompanyOtp(
      { body: { companyEmail } },
      sendOtpRes,
      (err) => { throw err; }
    );
    assert.equal(sendOtpRes.statusCode, 200);
    assert.ok(capturedOtp);

    const verifyOtpRes = createMockRes();
    await ambassadorController.verifyCompanyOtp(
      { body: { companyEmail, otp: capturedOtp } },
      verifyOtpRes,
      (err) => { throw err; }
    );
    assert.equal(verifyOtpRes.statusCode, 200);
    assert.equal(verifyOtpRes.body.verified, true);

    // 4. Submit Campus Ambassador request
    const submitRes = createMockRes();
    await ambassadorController.submitRequest(
      {
        headers: {},
        body: {
          studentEmail,
          password: 'Password123!',
          companyName: 'XyphX',
          companyEmail,
          reason: 'Leading campus developer club',
        },
      },
      submitRes,
      (err) => { throw err; }
    );
    assert.equal(submitRes.statusCode, 201);
    const requestId = submitRes.body.data._id;

    // Pending student still cannot log in as ambassador
    await assert.rejects(
      userService.authenticate(studentEmail, 'Password123!', 'ambassador'),
      { statusCode: 403 }
    );

    // 5. Admin approves the request
    const reviewRes = createMockRes();
    await ambassadorController.reviewRequest(
      {
        params: { id: requestId },
        user: { id: String(admin._id), role: 'admin' },
        body: { status: 'approved' },
      },
      reviewRes,
      (err) => { throw err; }
    );
    assert.equal(reviewRes.statusCode, 200);

    // 6. Approved student can log in as BOTH student and ambassador
    const studentLogin = await userService.authenticate(
      studentEmail,
      'Password123!',
      'student'
    );
    assert.ok(studentLogin.accessToken);
    assert.equal(studentLogin.role, 'student');
    assert.equal(studentLogin.loginAs, undefined);

    const ambassadorLogin = await userService.authenticate(
      studentEmail,
      'Password123!',
      'ambassador'
    );
    assert.ok(ambassadorLogin.accessToken);
    assert.equal(ambassadorLogin.role, 'student');
    assert.equal(ambassadorLogin.roleTag, 'Ambassador');
    assert.equal(ambassadorLogin.loginAs, 'ambassador');

    // 7. Approved Campus Ambassador can create, update, and delete Launchpad items
    const createLpRes = createMockRes();
    await launchpadController.create(
      {
        user: { id: String(student._id), role: 'student' },
        body: {
          position: 'Campus Tech Intern',
          company: 'TestAmbassadorCo',
          oneLiner: 'Work on campus tech tools',
          stipend: '₹20,000/mo',
          applyUrl: 'https://xyphx.com/apply',
          skills: ['React', 'Node.js'],
        },
      },
      createLpRes,
      (err) => { throw err; }
    );
    assert.equal(createLpRes.statusCode, 201);
    const lpId = String(createLpRes.body.data._id);

    const updateLpRes = createMockRes();
    await launchpadController.update(
      {
        params: { id: lpId },
        user: { id: String(student._id), role: 'student' },
        body: { position: 'Updated Campus Tech Intern' },
      },
      updateLpRes,
      (err) => { throw err; }
    );
    assert.equal(updateLpRes.statusCode, 200);
    assert.equal(updateLpRes.body.data.position, 'Updated Campus Tech Intern');

    const deleteLpRes = createMockRes();
    await launchpadController.remove(
      {
        params: { id: lpId },
        user: { id: String(student._id), role: 'student' },
      },
      deleteLpRes,
      (err) => { throw err; }
    );
    assert.equal(deleteLpRes.statusCode, 200);
  } finally {
    await Promise.all([
      User.deleteMany({ email: { $in: [studentEmail, adminEmail] } }),
      OtpVerification.deleteMany({ target: companyEmail }),
      CampusAmbassadorRequest.deleteMany({ companyEmail }),
      LaunchpadItem.deleteMany({ company: 'TestAmbassadorCo' }),
    ]);
    await mongoose.disconnect();
  }
});
