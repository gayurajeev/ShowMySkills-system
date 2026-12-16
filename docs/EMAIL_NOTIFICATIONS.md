# ShowMySkills Centralized Email Notification System

ShowMySkills uses **Resend** (`resend`) with **Handlebars** (`.hbs`) templates for all transactional emails.

## Brand Identity & Defaults

- **Application Name:** ShowMySkills
- **Sender Header:** `ShowMySkills <noreply@xyphx.com>`
- **Website URL:** `https://showmyskills.xyphx.com`
- **Logo URL:** `https://showmyskills.xyphx.com/logo.png`

## Environment Variables

Add these to `api/.env` (never commit real secrets to Git):

```env
RESEND_API_KEY=your_resend_api_key
EMAIL_FROM="ShowMySkills <noreply@xyphx.com>"
APP_URL=https://showmyskills.xyphx.com
```

## Verifying the Sending Domain in Resend (`xyphx.com`)

1. Log in to the [Resend Dashboard](https://resend.com/domains) and click **Add Domain**.
2. Enter `xyphx.com` and select your preferred region.
3. Add the DNS records provided by Resend to your DNS provider (e.g., Cloudflare / Route53):
   - **DKIM** (`TXT` record(s) under `resend._domainkey.xyphx.com`)
   - **SPF** (`TXT` / `MX` record for `send.xyphx.com`)
   - **DMARC** (`TXT` record under `_dmarc.xyphx.com`, recommended `v=DMARC1; p=none;`)
4. Click **Verify DNS Records** in Resend. Once status is **Verified**, `noreply@xyphx.com` can send production emails.
5. Create an API key under **API Keys** with **Sending access** for `xyphx.com` and set it as `RESEND_API_KEY` in `api/.env`.

## Architecture

- `api/src/emails/email.constants.js` — Brand constants, template names, and canonical subjects.
- `api/src/emails/email.template.js` — Compiles Handlebars templates inside `templates/layouts/main.hbs` and generates plain-text fallbacks.
- `api/src/emails/email.service.js` — Centralized `sendEmail({ to, subject, template, data, idempotencyKey })` with Resend SDK, retry on transient errors, and `EmailLog` idempotency.
- `api/src/emails/roleNormalization.js` — Normalizes `Student`, `Regular Student`, `Regular`, `null`, `Contributor`, `Promoter`, `Ambassador`, `Maintainer`, and `Admin` for role-assignment and role-change email triggers without altering DB filtering.
- `api/src/services/emailService.js` — Application-level email facade called by controllers and services.

## Implemented Triggers

| Event | Trigger Location | Template |
|---|---|---|
| Internship Approved / Rejected | `api/src/controllers/applicationController.js` (`updateStatus`) | `internship-approved.hbs`, `internship-rejected.hbs` |
| Account Deletion OTP | `api/src/services/userService.js` (`requestAccountDeletionOtp`) | `account-deletion-otp.hbs` |
| Email Verification | `api/src/services/userService.js` (`createUser`, `sendSignupOtp`) | `email-verification.hbs` |
| Forgot Password | `api/src/services/userService.js` (`sendPasswordResetOtp`) | `forgot-password.hbs` |
| Student Verification Approved / Rejected | `api/src/controllers/adminController.js` (`reviewVerification`) | `student-verification-approved.hbs`, `student-verification-rejected.hbs` |
| Role Assigned / Role Changed | `api/src/controllers/adminController.js` (`updateRoleTag`) | `role-assigned.hbs`, `role-changed.hbs` |
