# AROGYA — System Architecture

> **Tagline:** "Know What You Consume. Choose What Is Better."  
> **Scope:** Mobile-first, AI-assisted food and cosmetic product analysis web application.  
> **Core Principle:** Zero fabricated data. AI reads, structures, and explains verified text; deterministic, versioned code computes scores; nutrition and ingredient claims always carry provenance.

---

## 1. High-Level Architecture

```mermaid
flowchart TB
  Browser["Browser (React 18+ SPA, mobile-first)<br/>Camera Capture &bull; Upload &bull; Review &bull; Analysis"]
  Proxy["Nginx / Reverse Proxy<br/>Serves static SPA, proxies /api"]
  API["Express API (TypeScript, /api/v1)<br/>auth &bull; users &bull; scans &bull; products &bull; ingredients<br/>scoring &bull; recommendations &bull; favorites &bull; admin"]
  Worker["Background Worker (BullMQ)<br/>sharp preprocessing &bull; OCR &bull; Vision<br/>Matching &bull; Structuring"]
  PG[("PostgreSQL 16 + Prisma<br/>pg_trgm &bull; unaccent")]
  Redis[("Redis 7<br/>BullMQ queue &bull; Rate limits &bull; Cache")]
  Storage[("Object Storage<br/>S3 / Cloudflare R2 / MinIO (local disk fallback in dev)")]
  OCR["OCR Provider Adapter<br/>Google Cloud Vision / Tesseract.js / NotConfigured"]
  Vision["Vision / LLM Adapter<br/>Claude Vision / NotConfigured"]
  OFF["Open Food Facts Client<br/>v2 API + Cache + ODbL Attribution"]
  OBF["Open Beauty Facts Client<br/>v2 API + Cache + ODbL Attribution"]

  Browser -->|HTTPS JSON / multipart| Proxy
  Proxy --> API
  API --> PG
  API --> Redis
  API --> Storage
  API -->|enqueue jobs| Redis
  Worker -->|consume jobs| Redis
  Worker --> PG
  Worker --> Storage
  Worker --> OCR
  Worker --> Vision
  Worker --> OFF
  Worker --> OBF
  API --> OFF
  API --> OBF
```

### Architectural Principles
1. **Shared contract monorepo:** `apps/web`, `apps/api`, and `packages/shared` (Zod schemas, types, pure scoring engine, ingredient parser/normalizer, unit conversions, candidate ranking).
2. **Swappable adapters:** Every external integration (`OcrProvider`, `VisionProvider`, `ObjectStorage`, OFF/OBF HTTP clients) sits behind a typed interface. Missing credentials produce a `NotConfiguredError` and a visible UI notice—never fake responses.
3. **Async long-running pipelines:** Image preprocessing, OCR, vision observation, and candidate matching execute via background jobs (BullMQ when Redis is available; documented in-process fallback only for single-process dev/testing when `JOB_RUNNER=inline`).
4. **Pure deterministic scoring:** Both food and cosmetic scoring engines live in `packages/shared/src/scoring/` with zero I/O, immutable published `ScoringRuleSet` versions, and golden/property tests.
5. **Strict provenance & integrity:** Every nutrition field carries `database | label_ocr_confirmed | user_entered | estimate`. Estimates are excluded from scoring unless the user opts in. Unmatched ingredients are kept as `UNRECOGNIZED` and never dropped or guessed.
6. **Prompt-injection defense:** All text extracted from images is treated as untrusted data. Vision/LLM outputs are strictly validated against Zod schemas with one retry on validation failure, no tool execution, and no raw HTML rendering.

---

## 2. Monorepo Folder Tree

```text
arogya/
├── .github/
│   └── workflows/
│       └── ci.yml                       # Lint, typecheck, test, build, audit
├── apps/
│   ├── api/
│   │   ├── Dockerfile
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── vitest.config.ts
│   │   ├── prisma/
│   │   │   ├── schema.prisma            # PostgreSQL schema (UUIDs, pg_trgm, unaccent)
│   │   │   ├── migrations/              # SQL migrations incl. extensions & GIN/trgm indexes
│   │   │   └── seed.ts                  # Real, licensed reference data ONLY (E-numbers, INCI, refs, v1 rule sets)
│   │   └── src/
│   │       ├── index.ts                 # HTTP server entrypoint
│   │       ├── worker.ts                # BullMQ background worker entrypoint
│   │       ├── app.ts                   # Express app factory (middleware, routes, error handler)
│   │       ├── config/
│   │       │   ├── env.ts               # Startup Zod env validation (no secrets logged)
│   │       │   └── thresholds.ts        # Configurable identification/quality/scoring thresholds
│   │       ├── db/
│   │       │   └── prisma.ts            # Prisma client singleton
│   │       ├── middleware/
│   │       │   ├── auth.ts              # JWT verify, requireUser, requireAdmin
│   │       │   ├── errorHandler.ts      # Central { error: { code, message, details? } } handler
│   │       │   ├── rateLimit.ts         # Global, auth, scan, AI rate limits + Redis store
│   │       │   ├── requestId.ts         # X-Request-Id propagation + pino child logger
│   │       │   ├── csrf.ts              # Double-submit / Origin check for cookie-based refresh
│   │       │   └── validate.ts          # Zod body/query/params validator
│   │       ├── integrations/
│   │       │   ├── errors.ts            # NotConfiguredError, ProviderError, CircuitOpenError
│   │       │   ├── resilience.ts        # Timeout, exponential backoff retry, circuit breaker
│   │       │   ├── ocr/                 # OcrProvider interface + Cloud Vision + NotConfigured + test mock
│   │       │   ├── vision/              # VisionProvider interface + Claude Vision + NotConfigured + test mock
│   │       │   ├── storage/             # ObjectStorage interface + S3/R2/MinIO + LocalDisk dev adapter
│   │       │   ├── openfoodfacts/       # OFF v2 client (User-Agent, rate limiter, cache, ODbL metadata)
│   │       │   ├── openbeautyfacts/     # OBF v2 client (User-Agent, rate limiter, cache, ODbL metadata)
│   │       │   └── image/               # sharp preprocessing, magic-byte validation, quality metrics
│   │       ├── jobs/
│   │       │   ├── queue.ts             # BullMQ queue & inline dev runner
│   │       │   └── processors.ts        # Scan processing pipeline (product & ingredients)
│   │       ├── modules/
│   │       │   ├── auth/                # Register, login, refresh rotation, logout, password reset
│   │       │   ├── users/               # Profile, preferences, export, account deletion
│   │       │   ├── scans/               # Upload, status, text edit, add images, confirm, delete, history
│   │       │   ├── products/            # Search, detail, analysis, alternatives, compare, submissions
│   │       │   ├── ingredients/         # Search, detail + scientific references
│   │       │   ├── favorites/           # CRUD favorites
│   │       │   ├── scoring/             # Scoring service bridging DB & shared pure engine
│   │       │   ├── recommendations/     # Comparability filter & better-alternative ranking
│   │       │   ├── admin/               # Users, products, ingredients, refs, verification, AI review, rules, submissions, stats, errors
│   │       │   └── system/              # /health, /ready, /api/docs (OpenAPI 3)
│   │       ├── lib/
│   │       │   ├── crypto.ts            # argon2id, JWT, refresh/reset token hashing
│   │       │   ├── logger.ts            # pino structured logger with secret/PII redaction
│   │       │   └── openapi.ts           # OpenAPI 3 generator from Zod schemas
│   │       └── __tests__/               # Integration, security & edge-case tests
│   └── web/
│       ├── Dockerfile
│       ├── nginx.conf
│       ├── index.html
│       ├── package.json
│       ├── tsconfig.json
│       ├── vite.config.ts
│       ├── tailwind.config.ts
│       ├── postcss.config.js
│       ├── public/
│       └── src/
│           ├── main.tsx
│           ├── styles/
│           │   ├── tokens.css           # Design tokens (forest, mint, canvas, ink, caution, danger)
│           │   └── global.css           # Tailwind base, typography (Fraunces, Inter, Noto Sans Devanagari/Bengali)
│           ├── i18n/                    # i18next setup + en.json, hi.json, bn.json (scaffolded)
│           ├── lib/
│           │   ├── api.ts               # Single typed API client with refresh rotation & CSRF
│           │   ├── auth.tsx             # Auth context & route guards
│           │   ├── formatters.ts        # Units, nutrition, dates, provenance labels
│           │   └── imageQuality.ts      # Client-side type, size, resolution & Laplacian blur check
│           ├── components/
│           │   ├── ui/                  # Button, Card, Badge, Modal, Tabs, Skeleton, Toast, Input, Select
│           │   └── domain/              # ScoreRing, RatingBadge, FactorList, NutrientBar, MacroDonut,
│           │                            # IngredientCard, AdditiveChip, EvidenceBadge, CompletenessMeter,
│           │                            # ProductCard, CandidateCard, ImageUploader, QualityWarning,
│           │                            # EditableTextReview, ComparisonTable, EmptyState, ErrorState,
│           │                            # DisclaimerBanner, AttributionFooter, IntegrationNotice
│           ├── app/
│           │   ├── App.tsx
│           │   ├── router.tsx           # Route-level code splitting (all 16 page groups)
│           │   └── layouts/             # PublicLayout, AppLayout (mobile bottom nav + desktop sidebar), AdminLayout
│           ├── features/                # Feature hooks, queries & sub-components
│           │   ├── scan/
│           │   ├── analysis/
│           │   ├── products/
│           │   ├── auth/
│           │   ├── history/
│           │   ├── favorites/
│           │   ├── profile/
│           │   └── admin/
│           └── pages/                   # One folder per route (Section 13)
│               ├── landing/
│               ├── auth/
│               ├── dashboard/
│               ├── scan-product/
│               ├── scan-ingredients/
│               ├── scan-match/
│               ├── scan-ingredients-analysis/
│               ├── product-analysis/
│               ├── product-nutrition/
│               ├── product-alternatives/
│               ├── compare/
│               ├── history/
│               ├── favorites/
│               ├── profile/
│               ├── settings/
│               └── admin/
├── packages/
│   └── shared/
│       ├── package.json
│       ├── tsconfig.json
│       ├── vitest.config.ts
│       └── src/
│           ├── index.ts
│           ├── schemas/                 # Zod schemas: auth, user, scan, product, ingredient, scoring, admin, api
│           ├── scoring/                 # Pure, deterministic food & cosmetic engines + default rule sets
│           │   ├── types.ts
│           │   ├── defaults.ts          # Default AROGYA v1 food & cosmetic rule sets
│           │   ├── nutriscore2023.ts    # Published 2023 Nutri-Score point tables (general, beverages, fats/oils, cheese)
│           │   ├── food.ts              # Food scoring engine (nutrition 60%, additives 30%, organic 10%)
│           │   ├── cosmetic.ts          # Cosmetic scoring engine (hazard, exposure, regulatory, evidence)
│           │   └── index.ts
│           ├── ingredients/             # Pure ingredient parser, normalizer, E/INS/INCI helpers, allergen matcher
│           │   ├── parser.ts            # Comma + nested parentheses + percentages + contains/may contain
│           │   ├── normalizer.ts        # Lowercase, synonyms, E/INS/INCI lookup, fuzzy match, UNRECOGNIZED flag
│           │   └── segmenter.ts         # Segment raw OCR text into ingredients, nutrition, allergens, claims
│           ├── nutrition/               # Unit conversions (salt = sodium × 2.5, kcal ↔ kJ), reference intakes, provenance
│           ├── matching/                # OCR normalization (0/O, 1/l), query builder, transparent candidate ranker
│           ├── recommendations/         # Comparability checks & "why better" explanation generator
│           ├── constants/               # Disclaimer text, rating bands, limits, provenance enum
│           └── __tests__/               # Unit, golden & property tests
├── docs/
│   ├── ARCHITECTURE.md                  # This document
│   ├── DECISIONS.md                     # Library, version, API & scoring design decisions
│   ├── SETUP.md                         # Local setup, env vars, paid/free integration placeholders
│   ├── DEPLOYMENT.md                    # Docker Compose VPS & scalable cloud deployment, backups, rollback
│   ├── LICENSES.md                      # ODbL, DbCL, CC BY-SA & software attribution obligations
│   ├── PRIVACY.md                       # GDPR & India DPDP Act compliance notes, retention, deletion
│   ├── SCORING.md                       # Complete AROGYA food & cosmetic methodology & Nutri-Score 2023 ref
│   └── API.md                           # Endpoint reference & error envelopes
├── docker-compose.yml                   # Local dev: postgres, redis, minio, api, worker, web
├── .env.example
├── package.json                         # Workspace root scripts
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

---

## 3. Database Schema (PostgreSQL via Prisma)

Extensions enabled in migration: `pg_trgm`, `unaccent`, `pgcrypto` (if needed for UUIDs; Prisma uses `gen_random_uuid()` or app-side UUID v4).

| Model | Key Fields | Notes / Indexes |
| --- | --- | --- |
| `User` | `id`, `email` (unique), `passwordHash`, `name`, `role` (`USER\|ADMIN`), `locale`, `dietaryPrefs` (JSON), `retainImages` (bool), `failedLoginAttempts`, `lockedUntil`, `createdAt`, `updatedAt`, `deletedAt` | Soft delete; hard purge on account deletion request |
| `Session` | `id`, `userId`, `tokenHash` (unique), `expiresAt`, `revokedAt`, `userAgent`, `createdAt` | Rotating refresh tokens stored as SHA-256 hash |
| `PasswordResetToken` | `id`, `userId`, `tokenHash` (unique), `expiresAt`, `usedAt`, `createdAt` | Single-use hashed reset token |
| `Brand` | `id`, `name`, `normalizedName`, `aliases[]`, `createdAt`, `updatedAt` | Trigram GIN index on `normalizedName` |
| `Product` | `id`, `type` (`FOOD\|COSMETIC`), `name`, `normalizedName`, `brandId?`, `category`, `subcategory?`, `quantity?`, `barcode?`, `countries[]`, `source` (`OFF\|OBF\|USER\|ADMIN`), `sourceId`, `sourceUrl?`, `isOrganicCertified?`, `productForm?`, `verificationStatus` (`UNVERIFIED\|PENDING\|VERIFIED\|REJECTED`), `dataCompleteness` (0–1), `lastSyncedAt?`, `createdAt`, `updatedAt` | Unique `(source, sourceId)`, trigram GIN on `normalizedName` |
| `ProductImage` | `id`, `productId`, `storageKey`, `kind` (`FRONT\|BACK\|INGREDIENTS\|NUTRITION`), `license?`, `sourceUrl?`, `createdAt` | CC BY-SA attribution metadata |
| `ProductNutrition` | `id`, `productId`, `basis` (`PER_100G\|PER_100ML\|PER_SERVING`), `servingSizeG?`, `energyKcal?`, `energyKj?`, `fat?`, `saturatedFat?`, `carbs?`, `sugars?`, `addedSugars?`, `protein?`, `fibre?`, `salt?`, `sodium?`, `fruitVegLegumePct?`, `hasNonNutritiveSweeteners?`, `vitaminsMinerals` (JSON), `provenance` (JSON per field), `createdAt`, `updatedAt` | Unique `(productId, basis)` |
| `Ingredient` | `id`, `canonicalName` (unique), `inciName?`, `aliases[]`, `kind` (`FOOD_INGREDIENT\|ADDITIVE\|COSMETIC`), `eNumber?`, `insNumber?`, `functions[]`, `allergenTags[]`, `description?`, `isVegan?`, `isVegetarian?`, `createdAt`, `updatedAt` | GIN index on `aliases` |
| `ProductIngredient` | `id`, `productId`, `ingredientId?`, `position`, `rawText`, `percentage?`, `status` (`MATCHED\|UNRECOGNIZED`) | Preserves label order |
| `Additive` | `id`, `ingredientId` (unique), `eNumber`, `insNumber?`, `riskLevel` (`NONE\|LOW\|MODERATE\|HIGH\|UNKNOWN`), `functionClass?`, `regulatoryNotes` (JSON by region), `evidenceGrade` | Source-backed only |
| `CosmeticIngredientInfo` | `id`, `ingredientId` (unique), `hazardClass`, `irritationPotential`, `allergenFlag`, `isFragranceAllergen`, `restrictions` (JSON: EU Annex III–VI, BIS/CDSCO), `evidenceGrade`, `contestedNote?` | Separate from food |
| `ScientificReference` | `id`, `title`, `organization`, `url`, `year`, `summary`, `evidenceType`, `createdAt`, `updatedAt` | EFSA, IARC, SCCS, CIR, WHO, BIS, FSSAI |
| `IngredientReference` | `id`, `ingredientId`, `referenceId`, `claim`, `direction` (`POSITIVE\|NEUTRAL\|CONCERN\|CONTESTED`) | Links ingredients to citations |
| `ScoringRuleSet` | `id`, `type` (`FOOD\|COSMETIC`), `version` (unique per type), `status` (`DRAFT\|ACTIVE\|ARCHIVED`), `changelog`, `config` (JSON), `createdBy?`, `publishedAt?`, `createdAt`, `updatedAt` | Published versions immutable |
| `Scan` | `id`, `userId`, `kind` (`PRODUCT\|INGREDIENTS`), `detectedProductType?`, `status` (`UPLOADED\|PROCESSING\|NEEDS_REVIEW\|COMPLETE\|FAILED`), `failureCode?`, `failureMessage?`, `progressStage?`, `dailyQuotaDate?`, `createdAt`, `updatedAt` | Composite index `(userId, createdAt)` |
| `ScanImage` | `id`, `scanId`, `storageKey`, `mimeType`, `sizeBytes`, `width`, `height`, `sha256`, `qualityMetrics` (JSON), `deletedAt?`, `createdAt` | Supports retention cleanup |
| `OcrResult` | `id`, `scanImageId` (unique), `provider`, `modelVersion?`, `language?`, `rawText`, `blocks` (JSON), `editedText?`, `structuredData` (JSON), `createdAt`, `updatedAt` | Raw + user-edited kept side by side |
| `ProductMatchCandidate` | `id`, `scanId`, `productId`, `confidence`, `rank`, `evidence` (JSON), `selected` (bool), `rejected` (bool), `reviewedByAdminId?`, `createdAt` | Feeds admin AI review queue |
| `AnalysisResult` | `id`, `scanId?`, `productId?`, `ruleSetId`, `ruleSetVersion`, `totalScore?` (null if insufficient data), `rating`, `subScores` (JSON), `positives` (JSON), `concerns` (JSON), `missingInfo` (JSON), `explanation`, `completeness`, `includeEstimates` (bool), `createdAt` | Always records `ruleSetVersion` |
| `Favorite` | `id`, `userId`, `productId`, `createdAt` | Unique `(userId, productId)` |
| `ProductSubmission` | `id`, `userId`, `payload` (JSON), `imageKeys[]`, `status` (`PENDING\|APPROVED\|REJECTED`), `reviewedBy?`, `reviewNote?`, `createdAt`, `updatedAt` | Unknown product review queue |
| `AuditLog` | `id`, `actorId?`, `action`, `entity`, `entityId`, `diff` (JSON), `createdAt` | All admin mutations logged |
| `ErrorEvent` | `id`, `scope`, `code`, `message`, `context` (JSON), `requestId?`, `createdAt` | Redacted error monitoring |

---

## 4. API Endpoint Specification (`/api/v1`)

All responses use JSON except multipart uploads. Errors return `{ "error": { "code": string, "message": string, "details"?: unknown } }`. Paginated responses return `{ "items": T[], "total": number, "page": number, "pageSize": number }`.

- **System:** `GET /health`, `GET /ready`, `GET /api/docs` (non-production OpenAPI 3 UI/JSON)
- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh` (httpOnly cookie), `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`
- **Users:** `GET /users/me`, `PATCH /users/me`, `DELETE /users/me`, `GET /users/me/export`
- **Scans:** `POST /scans/product`, `POST /scans/ingredients`, `GET /scans`, `GET /scans/:id`, `GET /scans/:id/images/:imageId`, `PATCH /scans/:id/text`, `POST /scans/:id/images`, `POST /scans/:id/confirm`, `DELETE /scans/:id`
- **Products:** `GET /products/search?q=&type=`, `GET /products/:id`, `GET /products/:id/analysis`, `GET /products/:id/alternatives`, `POST /products/compare`, `POST /products/submissions`
- **Ingredients:** `GET /ingredients/search?q=`, `GET /ingredients/:id`
- **Favorites:** `GET /favorites`, `POST /favorites`, `DELETE /favorites/:productId`
- **Admin (ADMIN role required server-side):**
  - `GET/POST/PATCH/DELETE /admin/users`, `/admin/products`, `/admin/ingredients`, `/admin/references`
  - `GET/POST /admin/verification-queue`
  - `GET/PATCH /admin/ai-review`
  - `GET/POST/PATCH /admin/scoring-rules`, `POST /admin/scoring-rules/:id/preview`, `POST /admin/scoring-rules/:id/publish`
  - `GET /admin/submissions`, `POST /admin/submissions/:id/approve`, `POST /admin/submissions/:id/reject`
  - `GET /admin/stats`, `GET /admin/errors`

---

## 5. Edge Cases (Section 2.8) — Required UI & API States

1. Blurry photos → `NEEDS_BETTER_PHOTO` + client Laplacian variance warning & retake prompt.
2. Multiple products in one photo → `MULTIPLE_PRODUCTS_DETECTED` + prompt to crop/retake single item.
3. Unknown product → "We could not identify this product" + add back photo / manual search / Ingredients Scan / submit for review.
4. Missing ingredients → clear missing-data banner + option to add photo or manually paste text.
5. Incomplete nutrition label → proportional weight redistribution or `Insufficient data` when below minimum completeness.
6. Wrong OCR → side-by-side original image + editable review screen with low-confidence token highlights.
7. Multiple matches → top 5 ranked `CandidateCard` list with evidence; mandatory user selection.
8. Unsupported language → language warning + manual entry fallback (en, hi, bn hints first).
9. Network failure → retry button, preserved local edits where safe, clear `ErrorState`.
10. AI / OCR failure or timeout → circuit breaker, `ErrorEvent`, graceful `NotConfiguredError` notice or manual entry fallback.

---

## 6. Development Phases (Section 17)

- **Phase 0:** Plan & scaffold (docs, monorepo, tooling, CI, Docker Compose, design tokens, base UI kit).
- **Phase 1:** Foundation (Prisma schema, migrations, reference seed, auth + refresh rotation, user profile, export/deletion, upload pipeline + sharp preprocessing + storage adapters, error handling, rate limiting).
- **Phase 2:** Data layer (OFF/OBF v2 clients with caching/attribution, internal trigram search, ingredient & additive knowledge base, admin reference tools).
- **Phase 3:** Ingredients Photo Scan (preprocessing, OCR adapter, structuring, editable review, parser/normalizer, evidence display, ingredient analysis page).
- **Phase 4:** Scoring (food & cosmetic pure engines, Nutri-Score 2023, rule sets, explanation panel, completeness handling, nutrition analysis page & Recharts).
- **Phase 5:** Product Photo Scan (vision observation, query building, candidate ranking, confirmation flow, unknown product & submission flow, analysis dashboard).
- **Phase 6:** Recommendations & comparison (comparability engine, alternatives page, 2–4 product comparison, favorites & history).
- **Phase 7:** Admin console (verification queue, AI review, scoring rule editor with preview & publish, stats, error monitoring).
- **Phase 8:** Landing & polish (editorial landing page, Framer Motion respecting reduced motion, responsive 360px–desktop, WCAG 2.1 AA pass, i18n scaffolding en/hi/bn, route code splitting).
- **Phase 9:** Hardening & release (security tests, edge-case suite, docs completion, evaluation harness, build & CI verification).
