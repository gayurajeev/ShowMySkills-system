import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import { User } from "../api/src/models/User.js";
import { userService } from "../api/src/services/userService.js";
import { emailService } from "../api/src/services/emailService.js";

test("first-time login OTP is required only for admin and ambassador, not student or company", async () => {
  const password = "Password123!";
  const passwordHash = await bcrypt.hash(password, 4);

  const usersByEmail = {
    "student@test.com": {
      _id: new mongoose.Types.ObjectId(),
      name: "Student",
      email: "student@test.com",
      password: passwordHash,
      role: "student",
      roles: ["student"],
      accountType: "individual",
      accountStatus: "active",
      emailVerified: true,
      authVersion: 1,
      otpVerifiedPortals: [],
      refreshTokens: [],
      save: async function () { return this; },
      toObject: function () { return { ...this }; },
    },
    "company@test.com": {
      _id: new mongoose.Types.ObjectId(),
      name: "Company",
      email: "company@test.com",
      password: passwordHash,
      role: "company",
      roles: ["company"],
      accountType: "company",
      accountStatus: "active",
      emailVerified: true,
      authVersion: 1,
      otpVerifiedPortals: [],
      refreshTokens: [],
      save: async function () { return this; },
      toObject: function () { return { ...this }; },
    },
    "admin@test.com": {
      _id: new mongoose.Types.ObjectId(),
      name: "Admin",
      email: "admin@test.com",
      password: passwordHash,
      role: "admin",
      roles: ["student", "admin"],
      accountType: "individual",
      accountStatus: "active",
      emailVerified: true,
      authVersion: 1,
      otpVerifiedPortals: [],
      refreshTokens: [],
      save: async function () { return this; },
      toObject: function () { return { ...this }; },
    },
    "ambassador@test.com": {
      _id: new mongoose.Types.ObjectId(),
      name: "Ambassador",
      email: "ambassador@test.com",
      password: passwordHash,
      role: "student",
      roles: ["student", "ambassador"],
      accountType: "individual",
      accountStatus: "active",
      emailVerified: true,
      authVersion: 1,
      otpVerifiedPortals: [],
      refreshTokens: [],
      save: async function () { return this; },
      toObject: function () { return { ...this }; },
    },
  };

  const originalFindOne = User.findOne;
  const originalUpdateOne = User.updateOne;
  const ChallengeModel = mongoose.models.TwoFactorChallenge;
  const originalChallengeCreate = ChallengeModel.create;
  const originalSendOtp = emailService.sendVerificationOtp;
  const originalResendKey = process.env.RESEND_API_KEY;
  const originalReadyState = mongoose.connection.readyState;

  Object.defineProperty(mongoose.connection, "readyState", { value: 1, configurable: true });
  process.env.RESEND_API_KEY = "test-key";
  User.findOne = (query) => Promise.resolve(usersByEmail[String(query?.email || "").toLowerCase()] || null);
  User.updateOne = async () => ({ modifiedCount: 1 });
  ChallengeModel.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc });
  emailService.sendVerificationOtp = async () => ({ success: true });

  try {
    // Student & Company: no OTP on first login
    const studentRes = await userService.authenticate("student@test.com", password, "student");
    assert.equal(Boolean(studentRes.requiresTwoFactor), false);
    assert.ok(studentRes.accessToken);

    const companyRes = await userService.authenticate("company@test.com", password, "company");
    assert.equal(Boolean(companyRes.requiresTwoFactor), false);
    assert.ok(companyRes.accessToken);

    // Admin & Ambassador: OTP required on first login
    const adminFirst = await userService.authenticate("admin@test.com", password, "admin");
    assert.equal(adminFirst.requiresTwoFactor, true);

    const ambassadorFirst = await userService.authenticate("ambassador@test.com", password, "ambassador");
    assert.equal(ambassadorFirst.requiresTwoFactor, true);

    // Admin & Ambassador: no OTP once portal is in otpVerifiedPortals
    usersByEmail["admin@test.com"].otpVerifiedPortals = ["admin"];
    const adminRepeat = await userService.authenticate("admin@test.com", password, "admin");
    assert.equal(Boolean(adminRepeat.requiresTwoFactor), false);
    assert.ok(adminRepeat.accessToken);

    usersByEmail["ambassador@test.com"].otpVerifiedPortals = ["ambassador"];
    const ambassadorRepeat = await userService.authenticate("ambassador@test.com", password, "ambassador");
    assert.equal(Boolean(ambassadorRepeat.requiresTwoFactor), false);
    assert.ok(ambassadorRepeat.accessToken);
  } finally {
    User.findOne = originalFindOne;
    User.updateOne = originalUpdateOne;
    ChallengeModel.create = originalChallengeCreate;
    emailService.sendVerificationOtp = originalSendOtp;
    if (originalResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalResendKey;
    Object.defineProperty(mongoose.connection, "readyState", { value: originalReadyState, configurable: true });
  }
});
