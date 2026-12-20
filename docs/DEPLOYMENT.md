# AROGYA — Deployment Architecture & Operations Runbook

## Option A: Single VPS (Simple, Docker Compose)
1. Provision a Linux VPS with Docker & Docker Compose.
2. Point your domain DNS to the VPS and terminate TLS with **Nginx** or **Caddy**.
3. Copy `.env.example` to `.env`, set `NODE_ENV=production`, `COOKIE_SECURE=true`, strong `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`, `CORS_ORIGINS=https://your-domain.com`, and real database/storage/OCR/vision credentials.
4. Run database migrations & reference seed:
   ```bash
   docker compose run --rm api npx prisma migrate deploy
   docker compose run --rm api node apps/api/dist/index.js # after seeding
   ```
5. Start services:
   ```bash
   docker compose up -d --build
   ```

## Option B: Scalable Cloud Deployment
- **Frontend (`apps/web`):** Deploy static Vite build (`apps/web/dist`) to a CDN (Cloudflare Pages, Vercel, or S3+CloudFront). Proxy `/api/*` to the API origin.
- **API & Worker (`apps/api`):** Deploy separate containers from `apps/api/Dockerfile` (`CMD node apps/api/dist/index.js` and `node apps/api/dist/worker.js`) with `JOB_RUNNER=bullmq`.
- **Database:** Managed PostgreSQL 16+ with `pg_trgm` & `unaccent` enabled and automated daily backups.
- **Cache/Queue:** Managed Redis 7+.
- **Storage:** Private AWS S3 or Cloudflare R2 bucket (no public read access; images streamed via authenticated API route or short-lived signed URLs).

## Health & Readiness Probes
- Liveness: `GET /api/v1/health` (also `/health`)
- Readiness: `GET /api/v1/ready` (verifies database connectivity)

## Backup, Restore & Rollback
- **Database backups:** Automated nightly `pg_dump` encrypted at rest; test restores quarterly to a scratch database.
- **Release rollback:** Redeploy previous container image tag; Prisma migrations should remain backward-compatible across adjacent releases (expand-and-contract).
- **Logging:** Structured JSON via `pino` with automatic redaction of `Authorization`, `Cookie`, passwords, tokens, and API keys.
