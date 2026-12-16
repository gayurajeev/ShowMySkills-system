# Contributing to ShowMySkills

Thank you for contributing to **ShowMySkills**, an open-source skill verification and internship platform!

## Repository Structure

- `api/` — Express.js + Mongoose REST API
- `web/` — Next.js 16 (App Router) + Tailwind CSS frontend
- `tests/` — Monorepo integration and unit tests
- `deploy/` — Production deployment guide and host reverse-proxy example
- `docs/` — Architecture, API, setup, and email documentation

## Local Development (Without Docker)

1. Install dependencies from the repository root:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `api/.env` and `web/.env` and configure your local MongoDB, JWT secret, Google OAuth, and Resend credentials.
3. Start the backend and frontend dev servers:
   ```bash
   npm run api:dev
   npm run web:dev
   ```

## Running Tests & Builds

Before opening a pull request, verify:

```bash
npm run api:test
npm run web:build
```

## Pull Request Guidelines

- Branch from `dev` and open pull requests targeting `dev` (direct pushes to `dev` are protected).
- Use [Conventional Commits](https://www.conventionalcommits.org/) (e.g., `feat(auth): ...`, `fix(api): ...`, `docs: ...`).
- Keep PRs focused, include tests for new behavior or bug fixes, and never commit secrets or `.env` files.


