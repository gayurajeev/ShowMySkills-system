# 03 - Security Audit (Authentication, Authorization & OWASP)

## 1. Findings Summary

| ID | Severity | Title | CWE / OWASP | Location | Status |
|---|---|---|---|---|---|
| SEC-01 | **Critical** | Hardcoded JWT fallback secret in auth middleware & token signer | CWE-798 / A07:2021 | `api/src/middleware/authMiddleware.js:23`, `api/src/services/userService.js:319` | **FAIL** |
| SEC-02 | **Critical** | Unauthenticated `/api/monitoring/*` endpoints expose errors, stacks, and client IPs | CWE-200 / API1:2023 | `api/src/routes/monitoringRoutes.js:18-103` | **FAIL** |
| SEC-03 | **Critical** | `ReferenceError: authenticate is not defined` breaks `authRoutes.js` startup | CWE-755 | `api/src/routes/authRoutes.js:343-344` | **FAIL** |
| SEC-04 | **High** | `POST /api/launchpad` lacks admin role check & accepts raw `req.body` | CWE-285 / API5:2023 | `api/src/routes/launchpadRoutes.js:114`, `api/src/controllers/launchpadController.js:85-87` | **FAIL** |
| SEC-05 | **High** | `/uploads/college-ids`, `/uploads/admin-photos`, `/uploads/chat-attachments` served without auth | CWE-284 / A01:2021 | `api/src/app.js:115-122` | **FAIL** |
| SEC-06 | **Medium** | Swagger UI & `/api/docs.json` exposed in production | CWE-200 / API9:2023 | `api/src/app.js:150-158` | **FAIL** |
| SEC-07 | **Medium** | `jwt.verify` / `jwt.sign` omit explicit `algorithms: ['HS256']` and `issuer`/`audience` | CWE-347 / A07:2021 | `api/src/middleware/authMiddleware.js:26`, `api/src/services/userService.js:328` | **PARTIAL** |
| SEC-08 | **Medium** | CSP allows `'unsafe-inline'` and `'unsafe-eval'` in `scriptSrc` | CWE-693 / A05:2021 | `api/src/middleware/security.js:12` | **PARTIAL** |
| SEC-09 | **Low** | `localStorage` used for JWT storage on frontend (`tokenStorage`) | CWE-922 | `web/src/services/apiClient.js` | **PARTIAL** (Mitigated by React XSS escaping & no `dangerouslySetInnerHTML`) |

## 2. Detailed Verification Evidence

### SEC-01: Hardcoded JWT Fallback Secret (Critical)
- **Evidence:** `api/src/middleware/authMiddleware.js:23` and `api/src/services/userService.js:319` both contain `process.env.JWT_SECRET || 'dev_secret_key_showmyskills_2026'`.
- **Impact:** If `JWT_SECRET` is omitted in production, an attacker can forge arbitrary JWTs including `role: 'admin'`.
- **Recommended Fix:** In `NODE_ENV === 'production'`, throw an explicit startup error if `JWT_SECRET` is missing, shorter than 32 chars, or equals any known placeholder.

### SEC-02: Unauthenticated Monitoring Endpoints (Critical)
- **Evidence:** `api/src/routes/monitoringRoutes.js:18,37,57,81,103` mounts `/metrics`, `/requests`, `/errors`, `/stream`, and `/dashboard` without `authMiddleware` or `requireAdmin`.
- **Impact:** Exposes internal error stacks, memory metrics, request paths, and client IPs to any unauthenticated caller.
- **Recommended Fix:** Apply `authMiddleware` + `requireAdmin` (or disable in production unless authenticated as `admin`).

### SEC-03: `authenticate` Undefined in `authRoutes.js` (Critical)
- **Evidence:** `api/src/routes/authRoutes.js:4` imports `{ authMiddleware }`, while lines 343-344 pass `authenticate`. Confirmed by `npm run api:test` throwing `ReferenceError: authenticate is not defined`.
- **Recommended Fix:** Replace `authenticate` with `authMiddleware` on lines 343-344.

### SEC-04: Broken Function-Level Auth & Mass Assignment on Launchpad (High)
- **Evidence:** `api/src/routes/launchpadRoutes.js:114` only applies `authMiddleware`, and `launchpadController.js:87` calls `LaunchpadItem.create(req.body)`.
- **Recommended Fix:** Restrict `POST /api/launchpad` to `admin` role and allowlist fields from `req.body`.

### SEC-05: Unauthenticated Static Access to Sensitive Uploads (High)
- **Evidence:** `api/src/app.js:98-112` protects `/uploads/resumes`, but lines 115-122 expose all other `/uploads/*` directories publicly.
- **Recommended Fix:** Gate `/uploads/college-ids`, `/uploads/chat-attachments`, and `/uploads/admin-photos` behind `authMiddleware` + ownership/admin checks (or serve only public avatars/logos/posters).

## 3. OWASP Controls Verified as PASS
- **Password Hashing:** `bcrypt.hash(..., 10)` used consistently (`userService.js`). **PASS**
- **NoSQL / XSS / HPP Middleware:** `noSqlSanitizer`, `xssSanitizer`, `hppProtection` active in `app.js:58-60`. **PASS**
- **Frontend XSS Sinks:** Scan of `web/src` found 0 occurrences of `dangerouslySetInnerHTML`, `eval(`, or `new Function`. **PASS**
- **Rate Limiting:** Tiered limiters (`globalRateLimiter`, `authRateLimiter`, `otpRateLimiter`, `submissionRateLimiter`) configured in `security.js`. **PASS**
- **Google OAuth:** Server-side verification via Google `tokeninfo` & `userinfo` endpoints with `aud`/`azp` check and verified-email check (`userService.js:522-674`); `client_secret` not exposed in frontend. **PASS**
