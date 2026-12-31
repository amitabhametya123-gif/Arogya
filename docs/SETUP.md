# AROGYA — Local Setup & Integration Configuration

## Prerequisites
- **Node.js 20+** and **npm 10+** (or `pnpm`)
- **PostgreSQL 16+** with `pg_trgm` and `unaccent` extensions (or Docker)
- **Redis 7+** (optional in dev when `JOB_RUNNER=inline`; required for `JOB_RUNNER=bullmq`)

## 1. Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Generate strong random JWT secrets for staging/production:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## 2. Database Setup & Reference Seed
```bash
npm run db:generate
npm run db:deploy      # or `prisma db push` in dev
psql "$DATABASE_URL" -f apps/api/prisma/migrations/0001_extensions_and_indexes/migration.sql
npm run db:seed        # loads real reference data ONLY (zero invented products)
```

### Bulk-Importing Real Products (Open Food Facts / Open Beauty Facts)
Import real, ODbL-attributed products into PostgreSQL using `apps/api/scripts/import-openfacts.ts`:
```bash
# Recommended for large catalogs: stream a downloaded nightly JSONL/JSONL.GZ dump from openfoodfacts.org/data
npm run db:import:openfacts -- --file=./openfoodfacts-products.jsonl.gz --type=FOOD --country=en:india --require-complete --limit=5000 --score

# Small starter catalog (polite, rate-limited API v2 search with 6.5s spacing between pages)
npm run db:import:openfacts -- --live --type=FOOD --country=india --pages=2 --page-size=50 --require-complete --score
npm run db:import:openfacts -- --live --type=COSMETIC --country=india --pages=1 --page-size=50 --require-complete --score
```

To create an initial admin user during seeding, set both `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (min 8 chars) before running `npm run db:seed`.

## 3. External Integrations & Placeholder Behavior
AROGYA **never returns fake responses** when API credentials are missing. Unconfigured services return a typed `NotConfiguredError` (HTTP `503 NOT_CONFIGURED`) and display a visible UI notice with manual fallback paths.

| Service | Env Variables | Default Placeholder | Free Alternative |
| --- | --- | --- | --- |
| **OCR (English / Hindi / Bengali)** | `OCR_PROVIDER=tesseract` (default, free local Apache-2.0) or `OCR_PROVIDER=google_vision` + `GOOGLE_CLOUD_VISION_API_KEY=...` | `NotConfiguredOcrProvider` when `OCR_PROVIDER=none` | `TesseractOcrProvider` (`TESSERACT_LANGS=eng`, or `eng+hin+ben`) |
| **Vision / LLM Structuring** | `VISION_PROVIDER=anthropic`<br/>`ANTHROPIC_API_KEY=...`<br/>`ANTHROPIC_MODEL=claude-3-5-sonnet-latest` | `NotConfiguredVisionProvider` (manual search & deterministic parser enabled) | Self-host an open-source VLM behind the `VisionProvider` interface |
| **Object Storage** | `STORAGE_PROVIDER=s3`<br/>`S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | `LocalDiskObjectStorage` (`./.arogya-storage`) | MinIO via `docker-compose.yml` or local disk in dev |
| **Open Food Facts / Open Beauty Facts** | `OFF_BASE_URL`, `OBF_BASE_URL`, `OFF_USER_AGENT` | Enabled by default (no key required; rate-limited + cached) | Nightly OFF/OBF bulk data dumps |
| **Password Reset Email** | Not configured by default | Logs event without exposing token | Plug in SMTP / Resend / Postmark inside `modules/auth/routes.ts` |

## 4. Note on Google ML Kit
Google ML Kit is an on-device mobile SDK and cannot run on a Node.js backend. Use Google Cloud Vision or self-hosted Tesseract/PaddleOCR on the server.
