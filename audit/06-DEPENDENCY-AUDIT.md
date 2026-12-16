# 06 - Dependency & Supply Chain Audit

**Scanner:** `npm audit --omit=dev --json` & `npm audit --json`  
**Total Vulnerabilities:** 8 (3 Critical, 1 High, 4 Moderate)

## 1. Production Dependency Findings (`npm audit --omit=dev`)

| Package | Severity | Advisory Summary | Fix Available |
|---|---|---|---|
| `mongoose` | **Critical** | `sanitizeFilter` bypass via `$_internalSchemaXor`; `sanitizeProjection` bypasses | Yes (`npm audit fix` / upgrade Mongoose) |
| `mongodb` (transitive) | **Critical** | SRV validation redirect; timeout cross-user reply leak; OIDC env confusion | Yes |
| `cross-spawn` | **Critical** | Command/argument injection on Windows batch files | Yes |
| `zod` | **High** | Memory exhaustion on oversized constrained collections | Major (`zod@4.6.7`, evaluate compatibility) |
| `glob` | **Moderate** | AbortSignal bypass & brace `ignore` bypass | Yes |
| `minimatch` | **Moderate** | ReDoS / globparts amplification | Yes |
| `swagger-jsdoc` | **Moderate** | Transitive `glob` vulnerability | Yes |

## 2. Supply Chain & Lockfile Hygiene
- **Finding:** Multiple lockfiles exist across workspaces (`package-lock.json`, `api/package-lock.json`, `web/package-lock.json`, `web/pnpm-lock.yaml`). Standardize on root `package-lock.json` for npm workspaces and remove `web/pnpm-lock.yaml` if unused.
- **Finding:** `api/Dockerfile` and `web/Dockerfile` run `npm install` instead of `npm ci` against a lockfile, reducing build reproducibility.
- **Unavailable Scanners:** `semgrep`, `gitleaks`, `trivy`, `hadolint` were not installed in this environment (noted as NOT TESTED for those external binaries).
