# AROGYA — Architecture & Engineering Decisions

Recorded per Operating Rule 5 ("Verify current documentation, rate limits, licences and package versions before depending on them").

## ADR-001: Package Manager & Monorepo Layout
- **Decision:** Monorepo with `apps/web`, `apps/api`, and `packages/shared`, shipping both `pnpm-workspace.yaml` and npm `workspaces` in root `package.json`.
- **Context:** Local build environment has Node.js `v20.18.0` and npm `10.8.2` preinstalled (`pnpm` is not preinstalled globally). Using standard workspace config compatible with both `npm` and `pnpm` satisfies the monorepo layout while ensuring single-command local installs without global prerequisites.

## ADR-002: External Product Databases & Rate Limits
Verified on 2026-12-19 against Open Food Facts & Open Beauty Facts API documentation:
- **Endpoints:**
  - Open Food Facts: `https://world.openfoodfacts.org/api/v2/product/{barcode}.json` and `https://world.openfoodfacts.org/api/v2/search`
  - Open Beauty Facts: `https://world.openbeautyfacts.org/api/v2/product/{barcode}.json` and `https://world.openbeautyfacts.org/api/v2/search`
- **Mandatory Header:** Custom descriptive `User-Agent: AROGYA/0.1.0 (https://github.com/arogya-app; contact@arogya.example)` configured via `OFF_USER_AGENT` env var.
- **Rate Limits:** Published limits enforce ~`10 req/min/IP` for search endpoints and higher limits (`100 req/min/IP`, with conservative app-side capping at `15–60 req/min`) for product read endpoints. Both clients include an in-process token-bucket limiter, Postgres/Redis caching, and strict `fields=` projections to minimize payload size. Bulk ingestion must use nightly OFF/OBF data dumps, never scraping.
- **Licensing:** ODbL (database), DbCL (contents), CC BY-SA (product images). Every imported record stores `source` and `sourceUrl`, and product pages display visible attribution.

## ADR-003: Nutrient-Profiling Reference Algorithm (Food)
- **Decision:** Food nutritional quality sub-score (default weight 60% in AROGYA's methodology) uses the **2023 updated Nutri-Score algorithm** across four variants:
  - General solid foods (Energy kJ 0–10, SatFat 0–10, Sugars 0–15, Salt 0–20; Fiber 0–5, Protein 0–7 with N≥11 cap, FVL 0–5).
  - Cheese (exempt from N≥11 protein restriction).
  - Fats, oils, nuts & seeds (Energy from saturated fat scale, FVL oils bonus).
  - Beverages (unified milk/plant-drink/juice scale, water-only top band, +4 NNS penalty when non-nutritive sweeteners are declared).
- **Important:** Nutri-Score raw points are mapped linearly/piecewise into a transparent 0–100 sub-score inside `packages/shared/src/scoring/nutriscore2023.ts`. AROGYA explicitly documents that its composite 0–100 score (60% nutrition / 30% additives / 10% verified organic) is **AROGYA's own original methodology**, never claimed equivalent to Yuka or any third-party app.

## ADR-004: OCR & Vision Provider Adapters
- **Decision:** Define clean `OcrProvider` and `VisionProvider` interfaces in `apps/api/src/integrations/`.
  - `TesseractOcrProvider`: free, self-hosted local OCR using `tesseract.js` v7 (Apache-2.0) when `OCR_PROVIDER=tesseract`. Works offline with zero API keys; configurable `TESSERACT_LANGS` (default `eng`, supports `eng+hin+ben`).
  - `GoogleCloudVisionOcrProvider`: used only when `OCR_PROVIDER=google_vision` and `GOOGLE_CLOUD_VISION_API_KEY` is configured. Supports `en`, `hi`, `bn` language hints.
  - `ClaudeVisionProvider`: used only when `ANTHROPIC_API_KEY` is configured. Enforces strict JSON + Zod validation with one retry.
  - `NotConfiguredOcrProvider` / `NotConfiguredVisionProvider`: default when credentials are missing. Throws `NotConfiguredError`, which the API surfaces as a clearly labeled integration notice (`NOT_CONFIGURED`) and the UI explains with manual-entry fallback + setup link.
  - Mock providers are strictly gated to `NODE_ENV === 'test'` and test harnesses only. Never used in development or production responses.

## ADR-005: Storage Adapter
- **Decision:** `ObjectStorage` interface with `S3ObjectStorage` (AWS S3 / Cloudflare R2 / MinIO via `@aws-sdk/client-s3`) and `LocalDiskObjectStorage` for zero-Docker local development. Files are never served as raw executable static assets from the app origin; API streams authenticated downloads with safe headers (`Content-Type` from magic bytes, `X-Content-Type-Options: nosniff`, `Cache-Control: private`).

## ADR-006: Background Job Queue
- **Decision:** Use BullMQ backed by Redis in production and Docker Compose (`JOB_RUNNER=bullmq`). Support an explicit `JOB_RUNNER=inline` mode for single-process local dev/CI where Redis is absent, executing the exact same job processor functions asynchronously via `setImmediate`.

## ADR-007: Database Access & Local Testing
- **Decision:** Use Prisma ORM targeting PostgreSQL 16+ with `pg_trgm` and `unaccent` extensions. Include a full `schema.prisma`, initial SQL migration, and real reference-data `seed.ts`. Never seed fabricated commercial products.

## ADR-008: Security & Auth Choices
- **Password hashing:** `argon2` (`argon2id`).
- **Tokens:** Short-lived access JWT (15m default, in-memory on frontend) + rotating refresh token (7d default) stored as SHA-256 hash in DB and transmitted via `httpOnly`, `SameSite=Lax` (or `Strict`), `Secure` (in production HTTPS) cookie.
- **Image sanitization:** `file-type` magic-byte check + `sharp` decode, EXIF auto-rotate, full metadata strip, resize max edge 2048px, re-encode to JPEG/PNG/WebP.
- **Validation & Headers:** `zod` on every request, `helmet` with strict CSP, allowlisted `cors`, `express-rate-limit`, `pino` logger with redacted auth/cookie/secret fields.
