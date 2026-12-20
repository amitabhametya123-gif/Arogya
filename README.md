# AROGYA

> **Know What You Consume. Choose What Is Better.**

AROGYA is a mobile-first, photo-first food and cosmetic product analysis web application. It reads ingredient labels and front-of-pack photos, queries verified databases and scientific references, and computes transparent, deterministic scores out of 100—without ever fabricating nutrition values, ingredient claims, or mock API responses.

## Monorepo Layout
- `apps/web` — React 18+, Vite, TypeScript, Tailwind CSS, Framer Motion, Recharts, TanStack Query, React Hook Form + Zod, i18next (`en`, `hi`, `bn`).
- `apps/api` — Express, TypeScript, Prisma (PostgreSQL `pg_trgm`/`unaccent`), BullMQ, sharp, file-type, helmet, argon2id, JWT + rotating httpOnly refresh tokens, pino.
- `packages/shared` — Zod schemas, unit conversions, ingredient parser/segmenter/normalizer, candidate ranker, recommendation comparability selector, pure food & cosmetic scoring engines.

## Quick Start (Local Development)

```bash
cp .env.example .env
npm install
npm run build:shared
npm run db:generate
npm run dev
```

Or run the full stack with Docker Compose (PostgreSQL, Redis, MinIO, API, worker, web):

```bash
docker compose up --build
```

## Run Tests & Verification

```bash
npm run typecheck
npm run build
npm test
```

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Engineering Decisions](docs/DECISIONS.md)
- [Setup & Integration Placeholders](docs/SETUP.md)
- [Scoring Methodology](docs/SCORING.md)
- [API Reference](docs/API.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Data Sources & Licenses](docs/LICENSES.md)
- [Privacy & Compliance](docs/PRIVACY.md)

## Important Notice
Scores produced by AROGYA are informational estimates based on available data and are **not medical advice or a diagnosis**.
