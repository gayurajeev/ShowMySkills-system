# 11 - Prioritized Remediation Plan

## Priority 0 — Critical Blockers (Must Fix Immediately)
1. **SEC-03 / `authRoutes.js:343-344`**: Replace undefined `authenticate` with `authMiddleware` on `/delete-account/request-otp` and `/delete-account/confirm` (fixes `ReferenceError` crashing `app.js` and 34+ integration tests).
2. **SEC-01 / `authMiddleware.js:23`, `userService.js:319`**: Remove hardcoded `'dev_secret_key_showmyskills_2026'` fallback in production; fail fast on startup if `JWT_SECRET` is missing or weak in `NODE_ENV === 'production'`.
3. **SEC-02 / `monitoringRoutes.js:18-103`**: Protect all `/api/monitoring/*` routes with `authMiddleware` + `requireAdmin`.
4. **DEP-01 / `package.json`**: Upgrade `mongoose` / `mongodb` / `cross-spawn` via `npm audit fix` (without breaking major versions) to resolve Critical CVEs.

## Priority 1 — High-Severity Security Fixes
5. **SEC-04 / `launchpadRoutes.js:114`, `launchpadController.js:85-87`**: Require `admin` role on `POST /api/launchpad` and allowlist fields from `req.body`.
6. **SEC-05 / `app.js:115-122`**: Gate `/uploads/college-ids`, `/uploads/chat-attachments`, and `/uploads/admin-photos` behind `authMiddleware` + ownership/admin checks instead of open static serving.

## Priority 2 — Medium-Severity & Hygiene
7. **SEC-06 / `app.js:150-158`**: Disable `/api/docs`, `/api/docs.json`, and `/api/docs/swagger.json` in `NODE_ENV === 'production'` (or gate behind `authMiddleware` + `requireAdmin`).
8. **SEC-07 / `authMiddleware.js:26`, `userService.js:328`**: Specify `algorithms: ['HS256']` on `jwt.sign` / `jwt.verify`.
9. **INFRA-01 / `api/Dockerfile`**: Add non-root `USER node` and use `npm ci --omit=dev`.
10. **TEST-01 / `tests/`**: Update `tests/studentSignup.test.js` and `tests/adminDashboardCommunityTags.test.js` to match current approved product requirements, and fix `web/package.json` `"lint"` script.
11. **HYG-01**: Remove stray `api/reset-int03-test.js`, `web/AGENTS.md` (from git tracking), and unused `web/pnpm-lock.yaml`.
