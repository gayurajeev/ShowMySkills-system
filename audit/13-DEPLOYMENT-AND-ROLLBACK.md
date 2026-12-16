# 13 - Deployment & Rollback Runbook

## 1. Pre-Deployment Steps
1. Merge `feat/simplify-signup-forms` (and remediation PR) into `dev` / `main` after CI & review checks pass.
2. Verify `.env` files on the production host contain all required secrets (see `12-PRODUCTION-CHECKLIST.md`).
3. Build and start services:
   - Docker: `docker compose build --no-cache && docker compose up -d`
   - Bare-metal / PM2: `npm ci --omit=dev`, `npm run web:build`, restart `api` (`node src/server.js`) and `web` (`npm run start --prefix web`).

## 2. Post-Deployment Smoke Checks
1. `GET https://showmyskills.xyphx.com/api/health` -> expects `200` (`database.status === "connected"`).
2. `GET https://showmyskills.xyphx.com/` -> expects `200`.
3. `GET https://showmyskills.xyphx.com/api/monitoring/metrics` (unauthenticated) -> expects `401` (once SEC-02 is fixed).
4. Verify Google Sign-In on `/login` and Resend email delivery on password reset / signup.

## 3. Rollback Procedure
1. **Application Rollback:** `git checkout <previous-known-good-tag>` and rebuild/restart containers (`docker compose up -d --build`).
2. **Database:** No destructive schema migrations were introduced; new fields (`EmailLog`, optional `phone`, expanded `roleTag` enum) are backward-compatible. Restore from MongoDB snapshot if data corruption occurs.
3. **Credential Compromise:** Rotate `JWT_SECRET`, `RESEND_API_KEY`, `GOOGLE_CLIENT_SECRET`, and `MONGODB_URI` immediately and restart services.
