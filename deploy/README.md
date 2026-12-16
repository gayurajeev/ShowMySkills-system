# ShowMySkills production deployment

The Cloudflare Pages project serves `showmyskills.xyphx.com`. The college server serves `api.showmyskills.xyphx.com`. Changes move to `dev` for review, then through a release pull request from `dev` into `production`.

## College server

1. Install Docker Engine and Compose v2 on Linux. Point the API hostname at the server and allow inbound TCP 80 and 443 for Caddy certificate issuance. Start with a DNS-only record. If using the Cloudflare proxy later, use Full (strict) TLS and configure trusted proxy handling before enabling it.
2. Copy `.env.production.example` to `/etc/showmyskills/production.env` and restrict file access to the deployment account. Use URI-safe alphanumeric Mongo credentials and distinct random JWT secrets. Use the rotated storage credentials as `STORAGE_PRODUCT_KEY` and `STORAGE_PRODUCT_SECRET` along with the provisioned `STORAGE_PRODUCT_ID`. Add a Brevo API key and verified sender. Store these values on the college server.
3. From the checkout, bring up the stack and bootstrap the production account interactively.

```bash
compose=(docker compose --project-name showmyskills-production --env-file /etc/showmyskills/production.env -f compose.production.yml)
"${compose[@]}" up -d --build --wait
read -rsp 'Production admin password: ' ADMIN_BOOTSTRAP_PASSWORD
echo
export ADMIN_BOOTSTRAP_PASSWORD
"${compose[@]}" exec -T -e ADMIN_BOOTSTRAP_PASSWORD api node src/bootstrapAdmin.js
unset ADMIN_BOOTSTRAP_PASSWORD
curl -fsS https://api.showmyskills.xyphx.com/api/health
```

The bootstrap account is `admin@showmyskills.xyphx.com` and requires a unique password of at least 16 characters. Store it in a password manager. Mongo initialization runs only on a new volume. For existing data, back up and restore it into an authenticated database, then verify the admin account before release. Schedule encrypted off-host backups for Mongo and the uploads volume and test restores. Keep Docker volumes when rolling back a deployment.

4. Register a dedicated Linux GitHub Actions runner with the `showmyskills-production` label. Give its service account Docker access and read access to the env file. Restrict the runner and `production` environment to trusted production workflows. The production workflow rebuilds the API and checks its public health endpoint.

## Cloudflare Pages

Connect the existing GitHub repository and set its production branch to `production`. Set the root directory to the repository root, the build command to `npm run web:build`, and the output directory to `web/out`. Set `NODE_VERSION=22` and `NEXT_PUBLIC_API_URL=https://api.showmyskills.xyphx.com/api` in production build settings. Attach the frontend custom domain and disable previews connected to the production API. Cloudflare's Git integration deploys pushes to the production branch.

Google sign-in uses the configured web client and Google Identity Services popup. The frontend origin must be authorized in Google Cloud. This flow does not require a client secret or callback redirect URI. After deployment, test Student and Company sign-in, including the verification step on an account with two-factor authentication enabled.
