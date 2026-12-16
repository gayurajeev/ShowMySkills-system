import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';

import app from '../api/src/app.js';
import { resolveJwtSecret } from '../api/src/middleware/authMiddleware.js';

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${port}`,
      });
    });
  });
}

function makeToken(role = 'student') {
  const secret = resolveJwtSecret();
  return jwt.sign(
    { sub: '507f1f77bcf86cd799439011', email: `${role}@example.com`, role },
    secret,
    { expiresIn: '10m', algorithm: 'HS256' }
  );
}

test('SEC-01: resolveJwtSecret rejects missing/weak/placeholder secrets in production', (t) => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_SECRET;
  t.after(() => {
    process.env.NODE_ENV = prevEnv;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  });

  process.env.NODE_ENV = 'production';
  delete process.env.JWT_SECRET;
  assert.throws(() => resolveJwtSecret(), /JWT_SECRET/);

  process.env.JWT_SECRET = 'dev_secret_key_showmyskills_2026';
  assert.throws(() => resolveJwtSecret(), /JWT_SECRET/);

  process.env.JWT_SECRET = 'too-short';
  assert.throws(() => resolveJwtSecret(), /JWT_SECRET/);

  process.env.JWT_SECRET = 'a_very_strong_random_production_secret_key_32_plus_chars';
  assert.equal(resolveJwtSecret(), 'a_very_strong_random_production_secret_key_32_plus_chars');
});

test('SEC-02, SEC-03, SEC-04, SEC-05, SEC-06: Security boundaries enforced on HTTP routes', async (t) => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test_strong_jwt_secret_for_regression_suite_32chars';

  const { server, baseUrl } = await startTestServer();
  t.after(() => {
    server.close();
    process.env.NODE_ENV = prevEnv;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  });

  const studentToken = makeToken('student');
  const adminToken = makeToken('admin');

  // SEC-02: Monitoring routes require admin
  const monUnauth = await fetch(`${baseUrl}/api/monitoring/metrics`);
  assert.equal(monUnauth.status, 401);

  const monStudent = await fetch(`${baseUrl}/api/monitoring/errors`, {
    headers: { Authorization: `Bearer ${studentToken}` },
  });
  assert.equal(monStudent.status, 403);

  const monAdmin = await fetch(`${baseUrl}/api/monitoring/metrics`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(monAdmin.status, 200);

  // SEC-03: Account deletion route loads cleanly and enforces auth
  const delUnauth = await fetch(`${baseUrl}/api/auth/delete-account/request-otp`, {
    method: 'POST',
  });
  assert.equal(delUnauth.status, 401);

  // SEC-04: Launchpad POST requires admin
  const lpUnauth = await fetch(`${baseUrl}/api/launchpad`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ position: 'Test' }),
  });
  assert.equal(lpUnauth.status, 401);

  const lpStudent = await fetch(`${baseUrl}/api/launchpad`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${studentToken}`,
    },
    body: JSON.stringify({ position: 'Test' }),
  });
  assert.equal(lpStudent.status, 403);

  // SEC-05: Sensitive upload directories require authentication
  for (const sensitivePath of [
    '/uploads/college-ids/sample.png',
    '/uploads/chat-attachments/sample.png',
    '/uploads/admin-photos/sample.png',
  ]) {
    const res = await fetch(`${baseUrl}${sensitivePath}`);
    assert.equal(res.status, 401, `${sensitivePath} must return 401 unauthenticated`);
  }

  // Public open-source API documentation in production
  process.env.NODE_ENV = 'production';
  const docsPublic = await fetch(`${baseUrl}/api/docs.json`);
  assert.equal(docsPublic.status, 200);

  const rootDocs = await fetch(`${baseUrl}/`, { redirect: 'manual' });
  assert.equal(rootDocs.status, 302);
  assert.equal(rootDocs.headers.get('location'), '/api/docs');
});
