import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { generateTokenPair } from '../src/services/sessions.js';
import User from '../src/models/User.js';
import mongoose from 'mongoose';
import app from '../src/app.js';
import Application from '../src/models/Application.js';
import Internship from '../src/models/Internship.js';
import Notification from '../src/models/Notification.js';

test('posting edits lock terms and notify each applicant once', async () => {
  process.env.JWT_SECRET = 'posting-edits-local-test-only';
  await mongoose.connect(`mongodb://127.0.0.1:${Number(process.env.SMS_TEST_PORT) || 27017}/showmyskills_posting_edits_test`, {
    serverSelectionTimeoutMS: 3000,
  });
  const company = new mongoose.Types.ObjectId();
  const student = new mongoose.Types.ObjectId();
  const internship = new mongoose.Types.ObjectId();
  let server;
  try {
    await Internship.create({
      _id: internship, postedBy: company, company: 'Example Studio', role: 'Web Intern',
      description: 'Work with the product team', applicantsCount: 1,
    });
    await Application.create({
      internship, student, company, companyName: 'Example Studio', roleTitle: 'Web Intern',
      candidateSnapshot: { name: 'Student', email: 'posting-edits@example.invalid' },
    });
    const user = await User.create({ _id:company, role:'company', roles:['company'],accountType:'company',
      emailVerified:true, name:'Company',email:company+'@example.org',password:'test' });
    const bearer = (await generateTokenPair(user)).accessToken;
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}/api/internships/${internship}`;
    const edit = (body) => fetch(url, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal((await edit({ role: 'Changed terms' })).status, 409);
    assert.equal(await Notification.countDocuments({ user: student }), 0);
    const patch = { description: 'Work with the product team.' };
    assert.equal((await edit(patch)).status, 200);
    assert.equal((await edit(patch)).status, 200);
    const notices = await Notification.find({ user: student }).lean();
    assert.equal(notices.length, 1);
    assert.match(notices[0].desc, /Example Studio.*description.*Web Intern/);
    assert.equal(notices[0].link, `/internships/details?id=${internship}`);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await Notification.deleteMany({ user: student });
    await Application.deleteMany({ internship });
    await Internship.deleteOne({ _id: internship });
    await User.deleteOne({_id:company});
    await mongoose.disconnect();
  }
});
