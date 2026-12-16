# 07 - Performance & Scalability Audit

## 1. Frontend (`web/`)
- **Production Build:** `npm run web:build` (`next build --webpack`) completed in ~65s, generating 177 static/SSG routes with 0 errors. **PASS**
- **Bundle / Asset Observations:**
  - `<img>` tags are used directly instead of `next/image` in several pages (accepted for `/uploads/*` dynamic URLs, though static assets like `/logo.png` could leverage caching headers).
  - Unauthenticated background polling/requests on `/people` and `/internships` were observed in `next dev` logs (`/api/notifications`, `/api/bookmarks?type=candidate` returning `401` when logged out). Gating these client fetches behind `isAuthenticated` would eliminate unnecessary 401 traffic. **PARTIAL (Low)**

## 2. Backend (`api/`) & Database
- **Launchpad Pagination:** `launchpadController.list` does not clamp `Number(limit)` to a maximum (e.g., `Math.min(100, ...)`). **PARTIAL (Low)**
- **Response Compression:** `compression` middleware is not configured on Express (`app.js`), though Nginx handles proxy buffering. **PARTIAL (Low)**
- **Scalability & Load Testing:** Controlled load testing (`k6` / `Locust`) against an isolated staging environment was **NOT TESTED** in this read-only local audit.
