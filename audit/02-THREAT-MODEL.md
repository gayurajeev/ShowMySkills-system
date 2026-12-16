# 02 - Threat Model

## 1. Sensitive Assets

| Asset | Storage / Location | Sensitivity |
|---|---|---|
| User credentials & password hashes | MongoDB `User.password` (bcrypt) | Critical |
| JWT signing secrets (`JWT_SECRET`, `JWT_REFRESH_SECRET`) | Server env (`api/.env`) | Critical |
| OAuth Client Secret & Resend API Key | Server env (`api/.env`) | Critical |
| Student identity documents (`college-ids`, `resumes`, `admin-photos`) | `api/uploads/*` & centralized storage | High (PII) |
| Direct chat messages & support tickets | MongoDB `Message`, `SupportTicket` | High (Private) |
| OTP hashes & password reset tokens | MongoDB `OtpVerification`, `User` | High |

## 2. Entry Points & Trust Boundaries

1. **Public Internet -> Nginx (`:80/:443`) -> Next.js (`:3000`)**: Untrusted browser traffic.
2. **Public Internet -> Nginx -> Express API (`/api/*`, `/uploads/*`)**: Untrusted JSON, multipart uploads, and query parameters.
3. **Express API -> MongoDB**: Parameterized/Mongoose ODM queries; requires strict projection & sanitization.
4. **Express API -> External Services (Google OAuth, Resend, XyphX Storage)**: Outbound HTTPS calls.

## 3. Abuse Cases & Current Control Status

| Threat | Abuse Case | Current Control | Gap / Finding |
|---|---|---|---|
| **T-01 JWT Forgery** | Attacker signs admin JWT using known fallback string | `JWT_SECRET \|\| 'dev_secret_key_showmyskills_2026'` (`authMiddleware.js:23`, `userService.js:319`) | **Critical**: Hardcoded fallback secret |
| **T-02 Telemetry & Stack Exposure** | Attacker scrapes `/api/monitoring/errors` and `/api/monitoring/requests` | No auth middleware on `monitoringRoutes.js` | **Critical**: Unauthenticated exposure |
| **T-03 Unauthorized Launchpad Creation** | Student/company POSTs to `/api/launchpad` | `authMiddleware` only; no `requireAdmin` (`launchpadRoutes.js:114`) | **High**: Broken function-level auth + mass assignment |
| **T-04 Public PII Document Access** | Unauthenticated GET to `/uploads/college-ids/*` or `/uploads/chat-attachments/*` | Only `/uploads/resumes` is auth-gated (`app.js:98-122`) | **High**: Public static serving of sensitive uploads |
| **T-05 API Schema Recon** | Attacker enumerates all endpoints via `/api/docs.json` in prod | Swagger UI/JSON mounted unconditionally (`app.js:150-158`) | **Medium**: Exposed in production |
| **T-06 Mongoose Filter/Projection Bypass** | Crafted operator injection via `mongoose@^8.9.3` CVEs | `noSqlSanitizer` strips `$` and `.` on req, but Mongoose driver CVEs exist | **Critical** (Dependency CVE) |
