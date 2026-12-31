import { Prisma } from '@prisma/client';
import {
  normalizeIngredients,
  normalizeNutritionUnits,
  normalizeToken,
  NutritionValues,
  parseIngredientList,
} from '@arogya/shared';
import { prisma } from '../../db/prisma.js';
import { ExternalProductDTO } from '../../integrations/openfoodfacts/index.js';
import { loadIngredientKnowledgeBase } from '../scoring/service.js';
import { normalizeBarcode } from './source.js';

async function resolveBrandId(brandName?: string | null): Promise<string | null> {
  if (!brandName || !brandName.trim()) return null;
  const trimmed = brandName.trim();
  const normBrand = normalizeToken(trimmed);
  const existingBrand = await prisma.brand.findFirst({
    where: { normalizedName: normBrand },
  });
  if (existingBrand) return existingBrand.id;
  const createdBrand = await prisma.brand.create({
    data: {
      name: trimmed,
      normalizedName: normBrand,
    },
  });
  return createdBrand.id;
}

/**
 * Caches/upserts a REAL Open Food Facts or Open Beauty Facts record into PostgreSQL.
 * Enforces unique barcode: if a product with the same barcode already exists, it updates
 * that row instead of creating a duplicate.
 */
export async function upsertExternalProduct(dto: ExternalProductDTO) {
  const cleanBarcode = normalizeBarcode(dto.barcode);
  const brandId = await resolveBrandId(dto.brandName);
  const normalizedName = normalizeToken(dto.name);

  const hasCoreNutrition = Boolean(
    dto.nutrition &&
      (dto.nutrition.energyKcal != null || dto.nutrition.energyKj != null) &&
      dto.nutrition.saturatedFat != null &&
      dto.nutrition.sugars != null &&
      (dto.nutrition.salt != null || dto.nutrition.sodium != null)
  );
  const hasIngredients = Boolean(dto.ingredientsText && dto.ingredientsText.trim().length > 0);
  const initialCompleteness =
    dto.type === 'FOOD'
      ? Math.round((((hasCoreNutrition ? 0.6 : 0) + (hasIngredients ? 0.3 : 0)) / 0.9) * 100) / 100
      : hasIngredients
      ? 1
      : 0;

  // Check by unique barcode first, then fall back to (source, sourceId)
  const existingByBarcode = cleanBarcode
    ? await prisma.product.findUnique({ where: { barcode: cleanBarcode } })
    : null;
  const existing =
    existingByBarcode ??
    (await prisma.product.findUnique({
      where: { source_sourceId: { source: dto.source, sourceId: dto.sourceId } },
    }));

  let product;
  if (existing) {
    const keepAdminSource = existing.source === 'ADMIN' && existing.verified;
    product = await prisma.product.update({
      where: { id: existing.id },
      data: {
        name: dto.name,
        normalizedName,
        brandId: brandId ?? existing.brandId,
        category: dto.category,
        subcategory: dto.subcategory,
        quantity: dto.quantity,
        barcode: cleanBarcode ?? existing.barcode,
        countries: dto.countries,
        source: keepAdminSource ? existing.source : dto.source,
        sourceId: keepAdminSource ? existing.sourceId : dto.sourceId,
        sourceUrl: dto.sourceUrl,
        isOrganicCertified: dto.isOrganicCertified,
        verified: existing.verified,
        dataCompleteness: initialCompleteness,
        lastSyncedAt: new Date(),
      },
    });
  } else {
    try {
      product = await prisma.product.create({
        data: {
          type: dto.type,
          name: dto.name,
          normalizedName,
          brandId,
          category: dto.category,
          subcategory: dto.subcategory,
          quantity: dto.quantity,
          barcode: cleanBarcode,
          countries: dto.countries,
          source: dto.source,
          sourceId: dto.sourceId,
          sourceUrl: dto.sourceUrl,
          isOrganicCertified: dto.isOrganicCertified,
          verified: false,
          verificationStatus: 'UNVERIFIED',
          dataCompleteness: initialCompleteness,
          lastSyncedAt: new Date(),
        },
      });
    } catch (err) {
      // Handle concurrent barcode insert race by updating existing record
      if (
        cleanBarcode &&
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const raced = await prisma.product.findUniqueOrThrow({
          where: { barcode: cleanBarcode },
        });
        product = await prisma.product.update({
          where: { id: raced.id },
          data: {
            name: dto.name,
            normalizedName,
            brandId: brandId ?? raced.brandId,
            category: dto.category,
            subcategory: dto.subcategory,
            quantity: dto.quantity,
            countries: dto.countries,
            source: raced.source === 'ADMIN' && raced.verified ? raced.source : dto.source,
            sourceId: raced.source === 'ADMIN' && raced.verified ? raced.sourceId : dto.sourceId,
            sourceUrl: dto.sourceUrl,
            isOrganicCertified: dto.isOrganicCertified,
            dataCompleteness: initialCompleteness,
            lastSyncedAt: new Date(),
          },
        });
      } else {
        throw err;
      }
    }
  }

  // Upsert nutrition if present
  if (dto.nutrition) {
    const { values, provenance } = normalizeNutritionUnits(
      {
        energyKcal: dto.nutrition.energyKcal,
        energyKj: dto.nutrition.energyKj,
        fat: dto.nutrition.fat,
        saturatedFat: dto.nutrition.saturatedFat,
        carbs: dto.nutrition.carbs,
        sugars: dto.nutrition.sugars,
        protein: dto.nutrition.protein,
        fibre: dto.nutrition.fibre,
        salt: dto.nutrition.salt,
        sodium: dto.nutrition.sodium,
        fruitVegLegumePct: dto.nutrition.fruitVegLegumePct,
      },
      {},
      'database'
    );

    await prisma.productNutrition.upsert({
      where: {
        productId_basis: {
          productId: product.id,
          basis: dto.nutrition.basis,
        },
      },
      update: {
        energyKcal: values.energyKcal ?? null,
        energyKj: values.energyKj ?? null,
        fat: values.fat ?? null,
        saturatedFat: values.saturatedFat ?? null,
        carbs: values.carbs ?? null,
        sugars: values.sugars ?? null,
        protein: values.protein ?? null,
        fibre: values.fibre ?? null,
        salt: values.salt ?? null,
        sodium: values.sodium ?? null,
        fruitVegLegumePct: values.fruitVegLegumePct ?? null,
        provenance: provenance as object,
      },
      create: {
        productId: product.id,
        basis: dto.nutrition.basis,
        energyKcal: values.energyKcal ?? null,
        energyKj: values.energyKj ?? null,
        fat: values.fat ?? null,
        saturatedFat: values.saturatedFat ?? null,
        carbs: values.carbs ?? null,
        sugars: values.sugars ?? null,
        protein: values.protein ?? null,
        fibre: values.fibre ?? null,
        salt: values.salt ?? null,
        sodium: values.sodium ?? null,
        fruitVegLegumePct: values.fruitVegLegumePct ?? null,
        provenance: provenance as object,
      },
    });
  }

  // Upsert parsed ingredients (only if product has none saved yet)
  if (dto.ingredientsText) {
    const existingCount = await prisma.productIngredient.count({ where: { productId: product.id } });
    if (existingCount === 0) {
      const parsed = parseIngredientList(dto.ingredientsText);
      const { records } = await loadIngredientKnowledgeBase();
      const matched = normalizeIngredients(parsed.items, records);

      if (matched.length > 0) {
        await prisma.productIngredient.createMany({
          data: matched.map((m, idx) => ({
            productId: product.id,
            ingredientId: m.matchedRecord?.id ?? null,
            position: idx + 1,
            rawText: m.rawText,
            percentage: m.percentage,
            status: m.status,
          })),
        });
      }
    }
  }

  // Track external image attribution metadata
  if (dto.imageUrl) {
    const existingImg = await prisma.productImage.findFirst({
      where: { productId: product.id, storageKey: dto.imageUrl },
    });
    if (!existingImg) {
      await prisma.productImage.create({
        data: {
          productId: product.id,
          storageKey: dto.imageUrl,
          kind: 'FRONT',
          license: dto.imageLicense,
          sourceUrl: dto.sourceUrl,
        },
      });
    }
  }

  return product;
}

export interface UserPhotoProductInput {
  scanId: string;
  barcode?: string | null;
  type: 'FOOD' | 'COSMETIC';
  name?: string | null;
  brandName?: string | null;
  category?: string | null;
  ingredientsText: string;
  nutrition?: NutritionValues | null;
  nutritionBasis?: 'PER_100G' | 'PER_100ML' | 'PER_SERVING' | null;
  organicCertified?: boolean | null;
  cosmeticForm?: string | null;
  imageStorageKey?: string | null;
  completeness: number;
}

/**
 * Saves or updates a product extracted from a user-uploaded ingredient label photo.
 * Stores source = "user_photo" (ProductSource.USER) and verified = false.
 * If the barcode already exists, updates that row instead of creating a duplicate.
 */
export async function upsertUserPhotoProduct(input: UserPhotoProductInput) {
  const cleanBarcode = normalizeBarcode(input.barcode);
  const brandId = await resolveBrandId(input.brandName);
  const defaultName = cleanBarcode
    ? `Scanned Product (${cleanBarcode})`
    : input.type === 'COSMETIC'
    ? 'Scanned Cosmetic Label'
    : 'Scanned Food Label';
  const name = input.name?.trim() || defaultName;
  const normalizedName = normalizeToken(name);
  const category =
    input.category?.trim() || (input.type === 'COSMETIC' ? 'Personal care' : 'Packaged food');

  const existingByBarcode = cleanBarcode
    ? await prisma.product.findUnique({ where: { barcode: cleanBarcode } })
    : null;
  const existing =
    existingByBarcode ??
    (await prisma.product.findUnique({
      where: { source_sourceId: { source: 'USER', sourceId: input.scanId } },
    }));

  let product;
  let created = false;

  if (existing) {
    const keepAdmin = existing.source === 'ADMIN' && existing.verified;
    product = await prisma.product.update({
      where: { id: existing.id },
      data: {
        type: input.type,
        name: input.name?.trim() ? name : existing.name,
        normalizedName: input.name?.trim() ? normalizedName : existing.normalizedName,
        brandId: brandId ?? existing.brandId,
        category: input.category?.trim() ? category : existing.category,
        barcode: cleanBarcode ?? existing.barcode,
        source: keepAdmin ? existing.source : 'USER',
        isOrganicCertified: input.organicCertified ?? existing.isOrganicCertified,
        productForm: input.cosmeticForm ?? existing.productForm,
        verified: keepAdmin ? existing.verified : false,
        verificationStatus: keepAdmin ? existing.verificationStatus : 'UNVERIFIED',
        dataCompleteness: input.completeness,
      },
    });
  } else {
    try {
      product = await prisma.product.create({
        data: {
          type: input.type,
          name,
          normalizedName,
          brandId,
          category,
          barcode: cleanBarcode,
          source: 'USER',
          sourceId: input.scanId,
          isOrganicCertified: input.organicCertified ?? null,
          productForm: input.cosmeticForm ?? null,
          verified: false,
          verificationStatus: 'UNVERIFIED',
          dataCompleteness: input.completeness,
        },
      });
      created = true;
    } catch (err) {
      if (
        cleanBarcode &&
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const raced = await prisma.product.findUniqueOrThrow({
          where: { barcode: cleanBarcode },
        });
        const keepAdmin = raced.source === 'ADMIN' && raced.verified;
        product = await prisma.product.update({
          where: { id: raced.id },
          data: {
            type: input.type,
            name: input.name?.trim() ? name : raced.name,
            normalizedName: input.name?.trim() ? normalizedName : raced.normalizedName,
            brandId: brandId ?? raced.brandId,
            category: input.category?.trim() ? category : raced.category,
            source: keepAdmin ? raced.source : 'USER',
            isOrganicCertified: input.organicCertified ?? raced.isOrganicCertified,
            productForm: input.cosmeticForm ?? raced.productForm,
            verified: keepAdmin ? raced.verified : false,
            verificationStatus: keepAdmin ? raced.verificationStatus : 'UNVERIFIED',
            dataCompleteness: input.completeness,
          },
        });
      } else {
        throw err;
      }
    }
  }

  // Upsert confirmed nutrition values if provided
  if (input.nutrition && Object.values(input.nutrition).some((v) => v != null)) {
    const basis = input.nutritionBasis ?? 'PER_100G';
    const { values, provenance } = normalizeNutritionUnits(
      input.nutrition,
      {},
      'label_ocr_confirmed'
    );

    await prisma.productNutrition.upsert({
      where: {
        productId_basis: {
          productId: product.id,
          basis,
        },
      },
      update: {
        energyKcal: values.energyKcal ?? null,
        energyKj: values.energyKj ?? null,
        fat: values.fat ?? null,
        saturatedFat: values.saturatedFat ?? null,
        carbs: values.carbs ?? null,
        sugars: values.sugars ?? null,
        addedSugars: values.addedSugars ?? null,
        protein: values.protein ?? null,
        fibre: values.fibre ?? null,
        salt: values.salt ?? null,
        sodium: values.sodium ?? null,
        fruitVegLegumePct: values.fruitVegLegumePct ?? null,
        provenance: provenance as object,
      },
      create: {
        productId: product.id,
        basis,
        energyKcal: values.energyKcal ?? null,
        energyKj: values.energyKj ?? null,
        fat: values.fat ?? null,
        saturatedFat: values.saturatedFat ?? null,
        carbs: values.carbs ?? null,
        sugars: values.sugars ?? null,
        addedSugars: values.addedSugars ?? null,
        protein: values.protein ?? null,
        fibre: values.fibre ?? null,
        salt: values.salt ?? null,
        sodium: values.sodium ?? null,
        fruitVegLegumePct: values.fruitVegLegumePct ?? null,
        provenance: provenance as object,
      },
    });
  }

  // Replace ingredients with the user-confirmed label list
  if (input.ingredientsText.trim()) {
    const parsed = parseIngredientList(input.ingredientsText);
    const { records } = await loadIngredientKnowledgeBase();
    const matched = normalizeIngredients(parsed.items, records);

    await prisma.productIngredient.deleteMany({ where: { productId: product.id } });
    if (matched.length > 0) {
      await prisma.productIngredient.createMany({
        data: matched.map((m, idx) => ({
          productId: product.id,
          ingredientId: m.matchedRecord?.id ?? null,
          position: idx + 1,
          rawText: m.rawText,
          percentage: m.percentage,
          status: m.status,
        })),
      });
    }
  }

  // Track uploaded image reference (if stored)
  if (input.imageStorageKey) {
    const existingImg = await prisma.productImage.findFirst({
      where: { productId: product.id, storageKey: input.imageStorageKey },
    });
    if (!existingImg) {
      await prisma.productImage.create({
        data: {
          productId: product.id,
          storageKey: input.imageStorageKey,
          kind: 'INGREDIENTS',
          license: 'User-uploaded label photo',
        },
      });
    }
  }

  return { product, created };
}
