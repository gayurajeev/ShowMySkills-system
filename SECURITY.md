# Security Policy

## Supported Versions

Only the latest release on `main` and active development on `dev` receive security updates.

## Reporting a Vulnerability

We take the security of **ShowMySkills** seriously. If you discover a security vulnerability, please **do not** open a public GitHub issue.

Instead, report it privately by emailing **support@xyphx.com** with:
- A clear description of the vulnerability and potential impact.
- Step-by-step instructions or a minimal proof of concept to reproduce the issue.
- Affected files, endpoints, or versions.

We will acknowledge receipt within **48 hours** and aim to provide a remediation plan or patch within **7 days** for critical issues.

## Security Best Practices for Self-Hosters & Contributors

- Never commit `.env` files, API keys, OAuth client secrets, or database URIs.
- Always set a strong random `JWT_SECRET` (at least 32 characters) in production (`NODE_ENV=production`).
- Keep `RESEND_API_KEY` and `GOOGLE_CLIENT_SECRET` strictly on the backend.
