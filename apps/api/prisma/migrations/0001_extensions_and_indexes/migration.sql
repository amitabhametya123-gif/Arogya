-- Enable required PostgreSQL extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
CREATE EXTENSION IF NOT EXISTS "unaccent";

-- NOTE: Run `prisma migrate dev` or `prisma db push` against a live PostgreSQL 16+ database,
-- then apply these search indexes (Prisma does not natively emit pg_trgm / array GIN indexes):
CREATE INDEX IF NOT EXISTS "Brand_normalizedName_trgm_idx"
  ON "Brand" USING GIN ("normalizedName" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Product_normalizedName_trgm_idx"
  ON "Product" USING GIN ("normalizedName" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Ingredient_aliases_gin_idx"
  ON "Ingredient" USING GIN ("aliases");
