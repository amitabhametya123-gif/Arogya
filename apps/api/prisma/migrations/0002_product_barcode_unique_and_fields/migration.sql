-- Rename ProductSource enum values in PostgreSQL to match required source identifiers
ALTER TYPE "ProductSource" RENAME VALUE 'OFF' TO 'openfoodfacts';
ALTER TYPE "ProductSource" RENAME VALUE 'OBF' TO 'openbeautyfacts';
ALTER TYPE "ProductSource" RENAME VALUE 'USER' TO 'user_photo';
ALTER TYPE "ProductSource" RENAME VALUE 'ADMIN' TO 'admin';

-- Add boolean verified column and backfill from verificationStatus
ALTER TABLE "Product"
  ADD COLUMN IF NOT EXISTS "verified" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Product"
  SET "verified" = true
  WHERE "verificationStatus" = 'VERIFIED';

-- Rename timestamp columns on Product to created_at and updated_at
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Product' AND column_name = 'createdAt'
  ) THEN
    ALTER TABLE "Product" RENAME COLUMN "createdAt" TO "created_at";
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'Product' AND column_name = 'updatedAt'
  ) THEN
    ALTER TABLE "Product" RENAME COLUMN "updatedAt" TO "updated_at";
  END IF;
END $$;

-- Enforce unique barcode (PostgreSQL UNIQUE allows multiple NULLs)
DROP INDEX IF EXISTS "Product_barcode_idx";
CREATE UNIQUE INDEX IF NOT EXISTS "Product_barcode_key" ON "Product"("barcode");
