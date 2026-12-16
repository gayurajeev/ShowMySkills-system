# 09 - Infrastructure, CI/CD & Deployment Audit

## 1. Container & Compose Configuration
- **`api/Dockerfile`:**
  - Runs as `root` (missing non-root `USER node`). **FAIL (Medium)**
  - Uses `npm install --production` without `package-lock.json` (`npm ci --omit=dev`). **FAIL (Medium)**
- **`web/Dockerfile`:**
  - Runs as non-root `USER nextjs` (good), but `deps` stage uses `npm install` instead of `npm ci`. **PARTIAL (Low)**
- **`nginx/conf.d/default.conf`:**
  - Enforces HTTP -> HTTPS redirect (`301`), TLS 1.2/1.3, HSTS, `X-Frame-Options`, `X-Content-Type-Options`, and `Referrer-Policy`. **PASS**
  - Rate-limits `/api/` (`limit_req zone=api_limit burst=20 nodelay`). **PASS**
- **`docker-compose.yml`:**
  - Uses `version: '3.8'` (deprecated Compose v2 field) and unauthenticated MongoDB (`mongo:7.0`). **PARTIAL (Low/Medium)**

## 2. CI/CD & Release Engineering
- **`.github/workflows/`:** Not present in the repository (**FAIL / Medium** — no automated CI gate for tests, build, or `npm audit` before PR merge).
- **Branch Protection:** Confirmed active on `origin/dev` (`GH013: Changes must be made through a pull request`). **PASS**
