# 04 - API Security & Authorization Matrix

## 1. Endpoint Inventory & Authorization Matrix

| Route Prefix | Auth Guard | Role / Ownership Enforcement | Status |
|---|---|---|---|
| `/api/auth/login`, `/register`, `/google`, `/forgot-password`, `/reset-password` | Public (`authRateLimiter` / `otpRateLimiter`) | Role mismatch & anti-enumeration checks in `userService.js` | **PASS** |
| `/api/auth/delete-account/*` | Intended `authMiddleware` | **BROKEN**: references undefined `authenticate` (`authRoutes.js:343-344`) | **FAIL (Critical)** |
| `/api/auth/me`, `/logout-all` | `authMiddleware` | Scoped to `req.user.id` | **PASS** |
| `/api/admin/*` | `authMiddleware` + `requireAdmin` (`adminRoutes.js:18-19`) | Strictly `role === 'admin'` | **PASS** |
| `/api/admin-applications/*` | `authMiddleware` + `requireCoreAdmin` on admin routes | Public submit rate-limited (`authRateLimiter`) | **PASS** |
| `/api/applications/*` | `authMiddleware` | Student/company ownership checked in `applicationController.js` | **PASS** |
| `/api/internships` (POST/PUT/DELETE) | `authMiddleware` | Ownership & company/admin checks in controller | **PASS** |
| `/api/launchpad` (POST) | `authMiddleware` only | Missing `requireAdmin` + raw `req.body` mass assignment | **FAIL (High)** |
| `/api/monitoring/*` | **NONE** | Exposes metrics, requests, errors, SSE stream, HTML dashboard | **FAIL (Critical)** |
| `/api/docs`, `/api/docs.json` | **NONE** | Publicly exposes full OpenAPI spec in production | **FAIL (Medium)** |
| `/api/users/profile`, `/settings`, `/college/students` | `authMiddleware` | Sanitized via `profileUpdateSanitizer.js` & `roleSettingsPolicy.js` | **PASS** |
| `/api/upload/*`, `/api/media/*` | `authMiddleware` | Ownership checked on delete; MIME/size validated | **PASS** |
| `/api/chats/*`, `/api/bookmarks/*`, `/api/notifications/*`, `/api/verifications/*` | `authMiddleware` | Scoped to `req.user.id` | **PASS** |
| `/api/health`, `/health` | Public | Safe diagnostics; no secrets exposed | **PASS** |

## 2. Input Validation & Payload Limits
- Global JSON/URL-encoded body limit: `100kb` (`app.js:54-55`). **PASS**
- `validateLogin`, `validateRegister`, `validateProfileUpdate`, `validateInternshipPayload` enforced on key mutating routes. **PASS**
- Pagination on `launchpadController.js:28-35` uses `Number(limit)` without an upper cap (e.g. `Math.min(100, ...)`). **PARTIAL (Low)**
