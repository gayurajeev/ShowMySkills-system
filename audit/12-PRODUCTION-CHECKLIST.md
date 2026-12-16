# 12 - Production Checklist

## Environment & Secrets
- [ ] `NODE_ENV=production` on both `api` and `web`
- [ ] Strong 64+ char random `JWT_SECRET` and `JWT_REFRESH_SECRET` (never placeholder)
- [ ] `MONGODB_URI` pointing to production MongoDB Atlas / authenticated cluster with TLS
- [ ] `RESEND_API_KEY`, `EMAIL_FROM="ShowMySkills <noreply@xyphx.com>"`, `APP_URL=https://showmyskills.xyphx.com`
- [ ] `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `FRONTEND_URL=https://showmyskills.xyphx.com`
- [ ] `NEXT_PUBLIC_API_URL=https://api.showmyskills.xyphx.com/api` (or `https://showmyskills.xyphx.com/api` via Nginx)
- [ ] `NEXT_PUBLIC_GOOGLE_CLIENT_ID` set in `web` build environment
- [ ] `ALLOWED_ORIGINS=https://showmyskills.xyphx.com`

## External Services
- [ ] Resend domain `xyphx.com` DNS records (SPF, DKIM, DMARC) verified
- [ ] Google OAuth Consent Screen published to **Production** (not Testing) with `https://showmyskills.xyphx.com` in Authorized JavaScript origins
- [ ] Automated MongoDB backups + point-in-time recovery enabled and tested

## Release Gates
- [ ] All Priority 0 & Priority 1 remediations applied
- [ ] `npm run api:test` passes 100%
- [ ] `npm run web:build` passes 100%
- [ ] `npm audit --omit=dev` has 0 Critical / 0 High vulnerabilities
