# ShowMySkills

An open-source skill verification, portfolio showcase, and internship discovery platform built by **[XyphX](https://xyphx.com)**.

ShowMySkills connects students, startups, companies, campus ambassadors, and institutions through verified profiles, structured internship workflows, direct messaging, and public handle-based profile pages.

- **Web App:** https://showmyskills.xyphx.com
- **API Docs (Swagger):** https://showmyskills.xyphx.com/api/docs
- **OpenAPI JSON:** https://showmyskills.xyphx.com/api/docs/swagger.json
- **License:** Apache License 2.0

---

## Features & Portals

### Students
- **Public Portfolio (`/@username`):** Shareable portfolio page showcasing headline, skills, projects, certifications, achievements, stars, and resume (controlled by privacy settings).
- **Internship Discovery:** Interactive swipeable card deck, saved internships, full posting details, and multi-step application portal with custom company screening questions.
- **Applications & Messaging:** Track application statuses and communicate directly with recruiters.
- **Identity Verification:** Private College ID document upload and admin-reviewed student verification flow.
- **Skill Benchmarks & Launchpad:** Skill assessments and curated opportunities via Launchpad.
- **Profile Completion & Face Verification:** Completion tracking and client-side face detection using MediaPipe (`@mediapipe/tasks-vision`).

### Companies
- **Public Company Profile (`/company/@handle`):** Shareable organization page displaying company branding, tagline, location, website, hiring contact details, verified status, stats, awards/certifications, and live active openings.
- **Company Profile Editor (`/company/profile`):** Logo upload, establishment year, employee count (range or exact), tagline, mission, and a live 8-field **100% completion checklist** synced to both the database and posted internships.
- **Internship & Applicant Management:** Create, edit, close/reopen, and delete postings; configure default application questions; upload compressed poster images; review applications and message candidates.

### Campus Ambassadors
- Dedicated Launchpad portal (`/ambassador/launchpad`) and verified posting workflows for approved ambassadors.

### Colleges
- Verified institution dashboard (`/college/dashboard`), student roster (`/college/students`) restricted to approved matching student verifications, and institution profile management.

### Administrators
- Overview dashboard, analytics, user directory & community role tag management (`Student`, `Contributor`, `Promoter`, `Maintainer`, `Ambassador`, `Admin`), verification review queue, internship moderation, applications overview, and support ticket management.

### Guest Discovery
- Public browsing routes for internships (`/guest/internships`), people (`/guest/people`), launchpad (`/guest/launchpad`), student portfolios (`/@username`), and company profiles (`/company/@handle`).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Monorepo** | npm workspaces (`api`, `web`), Node.js `>=20.18` (`.nvmrc`: `v20.18.0`; CI runs Node 22) |
| **Backend (`api/`)** | Express 4, Mongoose 9, MongoDB 7 (replica set), JWT (`jsonwebtoken`), `bcryptjs`, `google-auth-library`, `zod`, `multer`, `handlebars`, `resend`, `nodemailer`, `swagger-jsdoc`, `swagger-ui-express`, `helmet`, `cors`, `express-rate-limit` |
| **Frontend (`web/`)** | Next.js 16 (App Router, static export in production), React 19, Tailwind CSS 4, Framer Motion, GSAP, `lucide-react`, `react-easy-crop`, `@mediapipe/tasks-vision` |
| **Storage & Email** | XyphX Centralized Object Storage (`storage.xyphx.com`) with local upload fallback; Resend email dispatch with Handlebars templates |
| **Testing** | Node.js built-in test runner (`node --test`) |
| **Deployment** | Docker & Docker Compose (MongoDB 7 replica set + API), Cloudflare Pages (static web export), GitHub Actions CI/CD |

---

## Repository Structure

```text
ShowMySkills-system/
├── api/                         # Express + Mongoose REST API
│   └── src/
│       ├── config/              # DB connection & Swagger/OpenAPI config
│       ├── controllers/         # Request handlers for all domains
│       ├── emails/              # Email service & Handlebars templates
│       ├── middleware/          # Auth, security, rate limiting, logging
│       ├── models/              # Mongoose schemas (User, Internship, Application, etc.)
│       ├── routes/              # Express route definitions
│       ├── scripts/             # Maintenance & migration scripts
│       ├── services/            # Business logic, storage, backup, sessions, 2FA
│       ├── utils/               # Profile completion, sanitization, policy helpers
│       ├── validators/          # Request payload validators
│       ├── app.js               # Express app & security middleware stack
│       └── server.js            # Entry point, startup sync & backup scheduler
├── web/                         # Next.js 16 (App Router) frontend
│   ├── public/                  # Static assets, _redirects, _headers, sw.js
│   └── src/
│       ├── app/                 # Routes (auth, student, company, admin, college, ambassador, guest, public profiles)
│       ├── components/          # Shared UI components (CompanyLogo, PortalGuard, modals, nav)
│       ├── config/              # Navigation & onboarding configuration
│       ├── context/             # React contexts
│       ├── features/            # Feature modules (internships, profile, settings, applications, people)
│       ├── hooks/               # Custom React hooks
│       ├── lib/                 # Shared helpers (internshipDeck, etc.)
│       └── services/            # Unified API client with silent JWT refresh
├── tests/                       # Monorepo integration & unit tests
├── api/tests/                   # API-focused unit & security tests
├── deploy/                      # MongoDB replica set init & healthcheck scripts
├── docs/                        # Architecture, API, setup, and email docs
├── .github/workflows/           # CI, production API, and production Web workflows
├── docker-compose.yml           # Local MongoDB replica set + API stack
├── compose.production.yml       # Production MongoDB replica set + API stack
├── .env.example                 # Environment variable template
├── CONTRIBUTING.md              # Contribution guidelines
├── SECURITY.md                  # Security & vulnerability reporting policy
└── LICENSE                      # Apache License 2.0
```

---

## API Overview

All API endpoints are mounted under `/api`:

| Prefix | Purpose |
| --- | --- |
| `/api/auth` | Registration, email OTP/link verification, login, Google OAuth, 2FA, token refresh, password reset, logout |
| `/api/users` | People directory, colleges list, private college roster, profile/settings updates, public company lookup (`/api/users/company/:handle`), public user lookup (`/:id`) |
| `/api/internships` | Discovery feed, strict detail view, CRUD management, company default screening questions |
| `/api/internship-actions` | Swipe/save/interest actions on internships |
| `/api/applications` | Student application submission, candidate tracking, company ATS status updates |
| `/api/bookmarks` | Saved internships and starred profiles |
| `/api/skills` | Skill assessments and submissions |
| `/api/launchpad` | Curated Launchpad opportunities |
| `/api/chats` | Direct conversations and messages |
| `/api/verifications` | Student identity verification submission and private document retrieval |
| `/api/notifications` | System and user notifications |
| `/api/support` | Support tickets and helpdesk endpoints |
| `/api/upload` & `/api/media` | File uploads (logos, avatars, posters, resumes, IDs) and centralized object storage proxy |
| `/api/admin` | Admin overview, user/role management, verification approvals, moderation, tickets, analytics |
| `/api/role-applications` | Role/portal applications and approvals |
| `/api/plans` | Plan and tier endpoints |
| `/api/monitoring` | System telemetry and error tracking |
| `/api/health` | Express + MongoDB health diagnostics (also mounted at `/health`) |
| `/api/system/backup` | Secret-protected manual database backup trigger (`POST`) |
| `/api/docs` | Interactive Swagger UI (`/api/docs/swagger.json` & `/api/docs.json` for raw spec) |

---

## Local Development

### Option 1: Without Docker

1. **Install dependencies** from the repository root:
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` into `api/.env` and `web/.env.local` (or `web/.env`) and set your local values (MongoDB URI with replica set, JWT secrets, Google Client ID, Resend API key, etc.).
3. **Start the backend and frontend dev servers:**
   ```bash
   # Terminal 1 — API (http://localhost:5000)
   npm run api:dev

   # Terminal 2 — Web (http://localhost:3000)
   npm run web:dev
   ```

> **Note:** In development, Next.js rewrites handle `/@:username` → `/people/profile?id=@:username` and `/company/@:username` → `/company/view?handle=@:username`. In production static export, these are handled by `web/public/_redirects` and `web/src/app/not-found.jsx`.

### Option 2: With Docker Compose (API + MongoDB Replica Set)

```bash
docker compose up --build
```

This starts MongoDB 7 configured as replica set `sms` and the API at `http://127.0.0.1:5000`. Run `npm run web:dev` locally for the frontend.

---

## Environment Variables

See [`.env.example`](.env.example) for the complete template. Key variables:

**Backend (`api/`):**
- `MONGODB_URI` (or `MONGO_ROOT_USER`, `MONGO_ROOT_PASSWORD`, `MONGO_APP_USER`, `MONGO_APP_PASSWORD` in production Compose)
- `JWT_SECRET`, `JWT_REFRESH_SECRET` (distinct random secrets, ≥ 32 characters in production)
- `API_BASE_URL`, `APP_URL`, `CLIENT_URL`, `ALLOWED_ORIGINS`
- `GOOGLE_CLIENT_ID`
- `RESEND_API_KEY`, `EMAIL_FROM`
- `STORAGE_BASE_URL`, `STORAGE_PRODUCT_ID`, `STORAGE_PRODUCT_KEY`, `STORAGE_PRODUCT_SECRET`
- `BACKUP_EMAIL_TO`, `BACKUP_CRON_ENABLED`, `BACKUP_CRON_SECRET`

**Frontend (`web/` — public values only):**
- `NEXT_PUBLIC_API_URL` (defaults to `http://localhost:5000/api` on localhost)
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`

---

## Scripts

### Root
| Command | Description |
| --- | --- |
| `npm run api:dev` | Start API dev server with `nodemon` |
| `npm run api:start` | Start API in production mode |
| `npm run api:test` | Run `node --test` across `tests/*.test.js` and `api/tests/**/*.test.js` |
| `npm run web:dev` | Start Next.js dev server |
| `npm run web:build` | Build Next.js production static export (`next build --webpack`) |
| `npm test` | Run root `tests/*.test.js` |

### API Maintenance Scripts (`api/`)
| Command | Description |
| --- | --- |
| `npm run create-admin --prefix api` | Create an administrator account |
| `npm run migrate:roles --prefix api` | Migrate legacy user role fields |
| `npm run migrate:college-ids --prefix api` | Migrate college ID documents |

---

## Testing & CI

Pull requests targeting `dev`, `main`, or `production` run three jobs in [`.github/workflows/ci.yml`](.github/workflows/ci.yml):
1. **API & Unit Tests:** Runs the verified API, security, auth, and notification test suite against MongoDB 7 (including an isolated replica set for authorization tests).
2. **Web Production Build:** Runs `npm run web:build` with `NEXT_PUBLIC_API_URL`.
3. **Dependency Security Audit:** Runs `npm audit --omit=dev --audit-level=high`.

---

## Security Highlights

- HTTP hardening via `helmet`, strict `cors`, and global rate limiting.
- Request sanitization for NoSQL injection, XSS, and HTTP parameter pollution.
- Private document protection: student identity documents (`/uploads/college-ids`) are blocked from public static routes, and resume downloads (`/uploads/resumes`) require owner or applicant-company authorization.
- Hashed OTPs with expiry and attempt limits, rotating JWT refresh tokens, and session revocation.
- Secret-protected backup trigger (`POST /api/system/backup`) using timing-safe comparison.
- To report a vulnerability, see [SECURITY.md](SECURITY.md) — email **support@xyphx.com**.

---

## Production Deployment

- **Backend & Database:** Deploy via [`compose.production.yml`](compose.production.yml) with environment secrets stored in `/etc/showmyskills/production.env`. Automated daily database backups run at `04:00 AM IST` when `BACKUP_CRON_ENABLED=true`.
- **Frontend:** Built as a static Next.js export (`output: "export"` in production) and deployed to Cloudflare Pages with only `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
- **Workflows:** See `.github/workflows/production-api.yml` and `.github/workflows/production-web.yml`.

---

## Additional Documentation

- [Architecture Overview](docs/architecture/overview.md)
- [API Documentation Guide](docs/api/api-docs.md)
- [Development Setup Guide](docs/development/setup.md)
- [Email Notifications Setup](docs/EMAIL_NOTIFICATIONS.md)
- [Contributing Guidelines](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)

---

## Contributing & License

Contributions are welcome! Please branch from `dev`, open pull requests targeting `dev`, and follow [Conventional Commits](https://www.conventionalcommits.org/) as described in [CONTRIBUTING.md](CONTRIBUTING.md).

Licensed under the [Apache License 2.0](LICENSE).
