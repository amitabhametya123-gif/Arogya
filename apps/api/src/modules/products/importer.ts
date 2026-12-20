import {
  normalizeIngredients,
  normalizeNutritionUnits,
  normalizeToken,
  parseIngredientList,
} from '@arogya/shared';
import { prisma } from '../../db/prisma.js';
import { ExternalProductDTO } from '../../integrations/openfoodfacts/index.js';
import { loadIngredientKnowledgeBase } from '../scoring/service.js';

/**
 * Caches/upserts a REAL Open Food Facts or Open Beauty Facts record into PostgreSQL
 * while preserving source, sourceUrl, CC BY-SA image attribution, and provenance tags.
 */
export async function upsertExternalProduct(dto: ExternalProductDTO) {
  let brandId: string | null = null;
  if (dto.brandName) {
    const normBrand = normalizeToken(dto.brandName);
    const existingBrand = await prisma.brand.findFirst({
      where: { normalizedName: normBrand },
    });
    if (existingBrand) {
      brandId = existingBrand.id;
    } else {
      const createdBrand = await prisma.brand.create({
        data: {
          name: dto.brandName,
          normalizedName: normBrand,
        },
      });
      brandId = createdBrand.id;
    }
  }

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

  const product = await prisma.product.upsert({
    where: {
      source_sourceId: {
        source: dto.source,
        sourceId: dto.sourceId,
      },
    },
    update: {
      name: dto.name,
      normalizedName,
      brandId,
      category: dto.category,
      subcategory: dto.subcategory,
      quantity: dto.quantity,
      barcode: dto.barcode,
      countries: dto.countries,
      sourceUrl: dto.sourceUrl,
      isOrganicCertified: dto.isOrganicCertified,
      dataCompleteness: initialCompleteness,
      lastSyncedAt: new Date(),
    },
    create: {
      type: dto.type,
      name: dto.name,
      normalizedName,
      brandId,
      category: dto.category,
      subcategory: dto.subcategory,
      quantity: dto.quantity,
      barcode: dto.barcode,
      countries: dto.countries,
      source: dto.source,
      sourceId: dto.sourceId,
      sourceUrl: dto.sourceUrl,
      isOrganicCertified: dto.isOrganicCertified,
      verificationStatus: 'UNVERIFIED',
      dataCompleteness: initialCompleteness,
      lastSyncedAt: new Date(),
    },
  });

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
      where: { productId: product.id, sourceUrl: dto.imageUrl },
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
