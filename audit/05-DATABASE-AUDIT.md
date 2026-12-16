# 05 - Database Security & Data Integrity Audit

## 1. Database Configuration (`api/src/config/db.js`)
- Uses Mongoose (`mongoose@^8.9.3`) with `serverSelectionTimeoutMS: 5000`, `connectTimeoutMS: 10000`, `socketTimeoutMS: 45000`.
- Degraded mode fallback allows `/api/health` to report `503` cleanly when DB is unreachable. **PASS**
- `docker-compose.yml` provisions `mongo:7.0` without authentication (`MONGO_INITDB_ROOT_USERNAME`/`PASSWORD` not configured for local compose). **PARTIAL (Medium)**

## 2. Schema & Data Integrity
- **Models Audited:** `User`, `Application`, `Internship`, `VerificationRequest`, `AdminApplication`, `OtpVerification`, `EmailLog`, `SupportTicket`, `Notification`, `Conversation`, `Message`, `Bookmark`, `Plan`, `SkillAssessment`, `SkillSubmission`, `LaunchpadItem`, `AnalyticsEvent`.
- **Sensitive Field Protection:** `User` queries use positive allowlists (`AUTHENTICATED_PROFILE_FIELDS`, `PUBLIC_PROFILE_FIELDS`, `DIRECTORY_PROFILE_FIELDS`) and strip `password`, `refreshTokens`, OTPs. **PASS**
- **Idempotency:** `EmailLog.idempotencyKey` has a `unique: true, sparse: true` index to prevent duplicate transactional emails. **PASS**
- **Account Deletion Integrity:** `userService.confirmAccountDeletion` deletes the `User` document after OTP verification, but does not cascade-clean or anonymize orphaned `Application`, `Message`, `Bookmark`, or `VerificationRequest` records. **PARTIAL (Low)**

## 3. Driver Vulnerabilities
- `npm audit` flagged **Critical** CVEs in `mongoose` (`^8.9.3`) and transitive `mongodb` driver (`sanitizeFilter` / `sanitizeProjection` bypasses, SRV validation). **FAIL (Critical)** — see `06-DEPENDENCY-AUDIT.md`.
