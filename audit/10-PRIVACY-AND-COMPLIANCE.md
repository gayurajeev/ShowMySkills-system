# 10 - Privacy & Compliance Assessment

## 1. Personal & Sensitive Data Collected
- **Students:** Name, email, optional phone/college/graduation year, skills, projects, resume PDFs, optional college ID documents.
- **Companies / Colleges:** Organization name, office email, website, logos.
- **Admins:** Name, email, phone, date of birth, photo (with explicit consent check in `adminApplicationService`).

## 2. Privacy Controls Status

| Control | Status | Evidence |
|---|---|---|
| Privacy Policy & Terms of Service pages | **PASS** | `/privacy` & `/terms` live, branded, referencing DPDP & international standards. |
| Account Deletion with OTP verification | **PARTIAL** | Implemented in `userService.js`, but `authRoutes.js:343` has `ReferenceError: authenticate`. |
| Private document access control | **FAIL (High)** | `/uploads/resumes` is auth-gated (`app.js:98`), but `/uploads/college-ids`, `/uploads/admin-photos`, `/uploads/chat-attachments` are served publicly (`app.js:115`). |
| Email enumeration protection (forgot password) | **PASS** | Generic response returned when email is not found (`userService.js`). |
| Sensitive data in logs | **PASS** | OTPs and reset tokens are never logged; email recipient is masked in `email.service.js`. |

*Note: Formal legal compliance under India's DPDP Act or GDPR requires qualified legal review.*
