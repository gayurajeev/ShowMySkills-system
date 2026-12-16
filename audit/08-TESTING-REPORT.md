# 08 - Testing Report

## 1. Executed Test Suites (Evidence)

| Command | Result | Details |
|---|---|---|
| `npm run web:build` | **PASS** | 177/177 static & SSG pages built cleanly (`Next.js 16.5.1`). |
| `node --test tests/emailNotificationSystem.test.js` | **PASS** | **7/7 passed** (all 13 email, role normalization, idempotency & failure resilience scenarios). |
| `npm run api:test` | **FAIL** | **369 tests: 328 passed, 41 failed.** |
| `npm run lint --prefix web` | **FAIL** | `next lint` exited with code 1 (`no such directory: ...\web\lint` under Next.js 16). |

## 2. Root Causes of `npm run api:test` Failures (41 failures)
1. **`authRoutes.js:343` (`ReferenceError: authenticate is not defined`)**: Caused `app.js` import to fail across integration test files (`profileEditing.test.js`, `resume.test.js`, `twoFactor.test.js`, etc.). **Critical blocker.**
2. **Legacy test assertions out of sync with approved requirement changes**:
   - `tests/studentSignup.test.js` (4 assertions) still expects `college`, `graduationYear`, `collegeId` to be required on student signup (removed per user request).
   - `tests/adminDashboardCommunityTags.test.js` (3 assertions) still expects `Regular Student` and rejects `Admin` tag (updated per user request to `Student`, `Contributor`, `Promoter`, `Ambassador`, `Maintainer`, `Admin`).
