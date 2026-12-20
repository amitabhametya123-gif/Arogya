import {
  calculateCosmeticScore,
  calculateFoodScore,
  CosmeticForm,
  CosmeticIngredientScoringInput,
  CosmeticRuleSetConfig,
  DEFAULT_COSMETIC_RULE_CONFIG,
  DEFAULT_COSMETIC_RULE_SET_VERSION,
  DEFAULT_FOOD_RULE_CONFIG,
  DEFAULT_FOOD_RULE_SET_VERSION,
  FoodAdditiveInput,
  FoodCategoryVariant,
  FoodRuleSetConfig,
  KnowledgeIngredientRecord,
  normalizeIngredients,
  normalizeNutritionUnits,
  NutritionProvenanceMap,
  NutritionValues,
  parseIngredientList,
  ScoreCalculationResult,
} from '@arogya/shared';
import { prisma } from '../../db/prisma.js';

export async function getActiveRuleSet(type: 'FOOD' | 'COSMETIC') {
  const existing = await prisma.scoringRuleSet.findFirst({
    where: { type, status: 'ACTIVE' },
    orderBy: { publishedAt: 'desc' },
  });
  if (existing) return existing;

  // Ensure a default rule set row exists if DB was not seeded yet
  const version =
    type === 'FOOD' ? DEFAULT_FOOD_RULE_SET_VERSION : DEFAULT_COSMETIC_RULE_SET_VERSION;
  const config = type === 'FOOD' ? DEFAULT_FOOD_RULE_CONFIG : DEFAULT_COSMETIC_RULE_CONFIG;

  return prisma.scoringRuleSet.upsert({
    where: { type_version: { type, version } },
    update: {},
    create: {
      type,
      version,
      status: 'ACTIVE',
      changelog: 'Auto-initialized default AROGYA rule set.',
      config: config as object,
      publishedAt: new Date(),
    },
  });
}

export function inferFoodCategoryVariant(category: string): FoodCategoryVariant {
  const lower = category.toLowerCase();
  if (/(beverage|drink|juice|soda|water|tea|coffee|milk|smoothie)/.test(lower)) return 'BEVERAGE';
  if (/(oil|butter|ghee|margarine|lard|spread|nut|seed)/.test(lower)) return 'FATS_OILS_NUTS';
  if (/\bcheese\b|\bpaneer\b/.test(lower)) return 'CHEESE';
  return 'GENERAL';
}

export async function loadIngredientKnowledgeBase(): Promise<{
  records: KnowledgeIngredientRecord[];
  byId: Map<
    string,
    {
      additive: {
        eNumber: string;
        functionClass: string | null;
        riskLevel: 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'UNKNOWN';
        evidenceGrade: 'STRONG' | 'LIMITED' | 'CONFLICTING' | 'NONE';
        regulatoryNotes: unknown;
      } | null;
      cosmeticInfo: {
        hazardClass: string;
        irritationPotential: string;
        allergenFlag: boolean;
        isFragranceAllergen: boolean;
        regulatoryStatus: string;
        restrictions: unknown;
        evidenceGrade: 'STRONG' | 'LIMITED' | 'CONFLICTING' | 'NONE';
        contestedNote: string | null;
      } | null;
      references: Array<{
        claim: string;
        direction: string;
        reference: {
          id: string;
          title: string;
          organization: string;
          url: string;
          year: number;
          summary: string;
          evidenceType: string;
        };
      }>;
    }
  >;
}> {
  const rows = await prisma.ingredient.findMany({
    include: {
      additive: true,
      cosmeticInfo: true,
      references: {
        include: { reference: true },
      },
    },
  });

  const records: KnowledgeIngredientRecord[] = [];
  const byId = new Map<
    string,
    {
      additive: {
        eNumber: string;
        functionClass: string | null;
        riskLevel: 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'UNKNOWN';
        evidenceGrade: 'STRONG' | 'LIMITED' | 'CONFLICTING' | 'NONE';
        regulatoryNotes: unknown;
      } | null;
      cosmeticInfo: {
        hazardClass: string;
        irritationPotential: string;
        allergenFlag: boolean;
        isFragranceAllergen: boolean;
        regulatoryStatus: string;
        restrictions: unknown;
        evidenceGrade: 'STRONG' | 'LIMITED' | 'CONFLICTING' | 'NONE';
        contestedNote: string | null;
      } | null;
      references: Array<{
        claim: string;
        direction: string;
        reference: {
          id: string;
          title: string;
          organization: string;
          url: string;
          year: number;
          summary: string;
          evidenceType: string;
        };
      }>;
    }
  >();

  for (const r of rows) {
    records.push({
      id: r.id,
      canonicalName: r.canonicalName,
      inciName: r.inciName,
      aliases: r.aliases,
      kind: r.kind,
      eNumber: r.eNumber,
      insNumber: r.insNumber,
      functions: r.functions,
      allergenTags: r.allergenTags,
      description: r.description,
      isVegan: r.isVegan,
      isVegetarian: r.isVegetarian,
    });
    byId.set(r.id, {
      additive: r.additive
        ? {
            eNumber: r.additive.eNumber,
            functionClass: r.additive.functionClass,
            riskLevel: r.additive.riskLevel,
            evidenceGrade: r.additive.evidenceGrade,
            regulatoryNotes: r.additive.regulatoryNotes,
          }
        : null,
      cosmeticInfo: r.cosmeticInfo
        ? {
            hazardClass: r.cosmeticInfo.hazardClass,
            irritationPotential: r.cosmeticInfo.irritationPotential,
            allergenFlag: r.cosmeticInfo.allergenFlag,
            isFragranceAllergen: r.cosmeticInfo.isFragranceAllergen,
            regulatoryStatus: r.cosmeticInfo.regulatoryStatus,
            restrictions: r.cosmeticInfo.restrictions,
            evidenceGrade: r.cosmeticInfo.evidenceGrade,
            contestedNote: r.cosmeticInfo.contestedNote,
          }
        : null,
      references: r.references,
    });
  }

  return { records, byId };
}

export interface ScoredIngredientCard {
  position: number;
  rawText: string;
  canonicalName: string | null;
  inciName: string | null;
  percentage: number | null;
  status: 'MATCHED' | 'UNRECOGNIZED';
  matchMethod: string;
  matchConfidence: number;
  category: string;
  eNumber: string | null;
  insNumber: string | null;
  functions: string[];
  riskLevel: string | null;
  evidenceGrade: string;
  description: string | null;
  aiSummary?: string | null;
  aiRole?: string | null;
  regulatoryNotes: unknown;
  allergens: string[];
  allergenFlag: boolean;
  isFragranceAllergen: boolean;
  regulatoryStatus: 'PERMITTED' | 'RESTRICTED' | 'BANNED' | 'UNKNOWN';
  contestedNote: string | null;
  references: Array<{
    id: string;
    title: string;
    organization: string;
    url: string;
    year: number;
    summary: string;
    evidenceType: string;
    claim: string;
    direction: string;
  }>;
  subIngredients: ScoredIngredientCard[];
}

export async function analyzeIngredientsText(params: {
  rawText: string;
  productType: 'FOOD' | 'COSMETIC';
  cosmeticForm?: CosmeticForm;
  foodCategoryVariant?: FoodCategoryVariant;
  nutrition?: NutritionValues | null;
  nutritionProvenance?: NutritionProvenanceMap;
  includeEstimates?: boolean;
  organicClaimConfirmed?: boolean;
  overrideRuleSet?: { id: string; version: string; config: unknown };
}): Promise<{
  result: ScoreCalculationResult;
  ingredientCards: ScoredIngredientCard[];
  contains: string[];
  mayContain: string[];
  ruleSetId: string;
}> {
  const parsed = parseIngredientList(params.rawText);
  const { records, byId } = await loadIngredientKnowledgeBase();
  const normalized = normalizeIngredients(parsed.items, records);
  const ruleSet = params.overrideRuleSet ?? (await getActiveRuleSet(params.productType));

  const mapCard = (m: (typeof normalized)[number]): ScoredIngredientCard => {
    const extra = m.matchedRecord ? byId.get(m.matchedRecord.id) : undefined;
    const refs = (extra?.references ?? []).map((lr) => ({
      id: lr.reference.id,
      title: lr.reference.title,
      organization: lr.reference.organization,
      url: lr.reference.url,
      year: lr.reference.year,
      summary: lr.reference.summary,
      evidenceType: lr.reference.evidenceType,
      claim: lr.claim,
      direction: lr.direction,
    }));

    return {
      position: m.position,
      rawText: m.rawText,
      canonicalName: m.matchedRecord?.canonicalName ?? null,
      inciName: m.matchedRecord?.inciName ?? null,
      percentage: m.percentage,
      status: m.status,
      matchMethod: m.matchMethod,
      matchConfidence: m.matchConfidence,
      category: m.matchedRecord?.kind ?? 'UNRECOGNIZED',
      eNumber: m.matchedRecord?.eNumber ?? null,
      insNumber: m.matchedRecord?.insNumber ?? null,
      functions: m.matchedRecord?.functions ?? [],
      riskLevel: extra?.additive?.riskLevel ?? extra?.cosmeticInfo?.hazardClass ?? null,
      evidenceGrade:
        extra?.additive?.evidenceGrade ?? extra?.cosmeticInfo?.evidenceGrade ?? 'NONE',
      description: m.matchedRecord?.description ?? null,
      regulatoryNotes: extra?.additive?.regulatoryNotes ?? extra?.cosmeticInfo?.restrictions ?? null,
      allergens: m.detectedAllergens,
      allergenFlag: extra?.cosmeticInfo?.allergenFlag ?? m.detectedAllergens.length > 0,
      isFragranceAllergen: extra?.cosmeticInfo?.isFragranceAllergen ?? false,
      regulatoryStatus:
        (extra?.cosmeticInfo?.regulatoryStatus as ScoredIngredientCard['regulatoryStatus']) ??
        'UNKNOWN',
      contestedNote: extra?.cosmeticInfo?.contestedNote ?? null,
      references: refs,
      subIngredients: m.subIngredients.map(mapCard),
    };
  };

  const ingredientCards = normalized.map(mapCard);
  const allAllergens = new Set<string>([...parsed.contains, ...parsed.mayContain.map((x) => `May contain: ${x}`)]);
  for (const c of ingredientCards) {
    for (const a of c.allergens) allAllergens.add(a);
  }

  let result: ScoreCalculationResult;
  if (params.productType === 'FOOD') {
    const additives: FoodAdditiveInput[] = [];
    const walk = (cards: ScoredIngredientCard[]) => {
      for (const c of cards) {
        if (c.category === 'ADDITIVE' && c.eNumber) {
          additives.push({
            code: c.eNumber,
            name: c.canonicalName ?? c.rawText,
            riskLevel: (c.riskLevel as FoodAdditiveInput['riskLevel']) ?? 'UNKNOWN',
            functionClass: c.functions[0] ?? null,
            evidenceGrade: c.evidenceGrade as FoodAdditiveInput['evidenceGrade'],
            source: c.references[0]?.organization ?? null,
          });
        }
        walk(c.subIngredients);
      }
    };
    walk(ingredientCards);

    const normalizedNut = params.nutrition
      ? normalizeNutritionUnits(
          params.nutrition,
          params.nutritionProvenance ?? {},
          'label_ocr_confirmed'
        )
      : null;

    result = calculateFoodScore(
      {
        categoryVariant: params.foodCategoryVariant ?? 'GENERAL',
        nutrition: normalizedNut?.values ?? null,
        nutritionProvenance: normalizedNut?.provenance ?? {},
        includeEstimates: params.includeEstimates,
        additives: parsed.items.length > 0 ? additives : null,
        organicCertified: params.organicClaimConfirmed ? true : null,
        allergens: Array.from(allAllergens),
        dataSources: ['User-confirmed label text'],
      },
      ruleSet.config as unknown as FoodRuleSetConfig,
      ruleSet.version
    );
  } else {
    const cosIngredients: CosmeticIngredientScoringInput[] = ingredientCards.map((c, idx) => ({
      name: c.canonicalName ?? c.rawText,
      position: idx + 1,
      hazardClass: (c.riskLevel as CosmeticIngredientScoringInput['hazardClass']) ?? 'UNKNOWN',
      allergenFlag: c.allergenFlag,
      isFragranceAllergen: c.isFragranceAllergen,
      regulatoryStatus: c.regulatoryStatus,
      evidenceGrade: (c.evidenceGrade as CosmeticIngredientScoringInput['evidenceGrade']) ?? 'NONE',
      source: c.references[0]?.organization ?? null,
      contestedNote: c.contestedNote,
    }));

    result = calculateCosmeticScore(
      {
        form: params.cosmeticForm ?? 'LEAVE_ON',
        ingredients: cosIngredients,
        dataSources: ['User-confirmed label text'],
      },
      ruleSet.config as unknown as CosmeticRuleSetConfig,
      ruleSet.version
    );
  }

  return {
    result,
    ingredientCards,
    contains: parsed.contains,
    mayContain: parsed.mayContain,
    ruleSetId: ruleSet.id,
  };
}

export async function scoreAndPersistProduct(
  productId: string,
  options: { scanId?: string; includeEstimates?: boolean; overrideRuleSet?: { id: string; version: string; config: unknown } } = {}
) {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    include: {
      brand: true,
      nutrition: true,
      ingredients: {
        orderBy: { position: 'asc' },
        include: {
          ingredient: {
            include: {
              additive: true,
              cosmeticInfo: true,
              references: { include: { reference: true } },
            },
          },
        },
      },
    },
  });

  const ruleSet = options.overrideRuleSet ?? (await getActiveRuleSet(product.type));
  const dataSources = [
    product.source === 'OFF'
      ? 'Open Food Facts (ODbL)'
      : product.source === 'OBF'
      ? 'Open Beauty Facts (ODbL)'
      : `AROGYA ${product.source}`,
  ];

  let result: ScoreCalculationResult;

  if (product.type === 'FOOD') {
    const nut =
      product.nutrition.find((n) => n.basis === 'PER_100G') ??
      product.nutrition.find((n) => n.basis === 'PER_100ML') ??
      null;

    let additives: FoodAdditiveInput[] | null = null;
    if (product.ingredients.length > 0) {
      const seenCodes = new Set<string>();
      const collected: FoodAdditiveInput[] = [];
      const addRecord = (
        code: string,
        name: string,
        riskLevel: FoodAdditiveInput['riskLevel'],
        functionClass: string | null,
        evidenceGrade: FoodAdditiveInput['evidenceGrade'],
        source: string | null
      ) => {
        const key = code.toLowerCase();
        if (seenCodes.has(key)) return;
        seenCodes.add(key);
        collected.push({ code, name, riskLevel, functionClass, evidenceGrade, source });
      };

      for (const pi of product.ingredients) {
        if (pi.ingredient?.additive) {
          addRecord(
            pi.ingredient.additive.eNumber,
            pi.ingredient.canonicalName,
            pi.ingredient.additive.riskLevel,
            pi.ingredient.additive.functionClass,
            pi.ingredient.additive.evidenceGrade,
            pi.ingredient.references[0]?.reference.organization ?? null
          );
        }
      }

      // Also detect E/INS additives nested inside compound ingredients like Seasoning (Acidity Regulators (330, 296, 334)...)
      const nestedCodes = new Set<string>();
      for (const pi of product.ingredients) {
        if (!pi.rawText.includes('(')) continue;
        const parsedNested = parseIngredientList(pi.rawText);
        const visit = (items: typeof parsedNested.items) => {
          for (const it of items) {
            for (const c of it.eNumbers) nestedCodes.add(c.toLowerCase());
            for (const c of it.insNumbers) nestedCodes.add(c.toLowerCase());
            if (it.subIngredients.length > 0) visit(it.subIngredients);
          }
        };
        visit(parsedNested.items);
      }

      if (nestedCodes.size > 0) {
        const { records, byId } = await loadIngredientKnowledgeBase();
        for (const rec of records) {
          if (rec.kind !== 'ADDITIVE' || !rec.eNumber) continue;
          const eMatch = nestedCodes.has(rec.eNumber.toLowerCase());
          const insMatch = rec.insNumber ? nestedCodes.has(rec.insNumber.toLowerCase()) : false;
          if (!eMatch && !insMatch) continue;
          const extra = byId.get(rec.id);
          if (!extra?.additive) continue;
          addRecord(
            extra.additive.eNumber,
            rec.canonicalName,
            extra.additive.riskLevel,
            extra.additive.functionClass,
            extra.additive.evidenceGrade,
            extra.references[0]?.reference.organization ?? null
          );
        }
      }

      additives = collected;
    }

    const allergens = Array.from(
      new Set(product.ingredients.flatMap((pi) => pi.ingredient?.allergenTags ?? []))
    );

    result = calculateFoodScore(
      {
        categoryVariant: inferFoodCategoryVariant(product.category),
        nutrition: nut
          ? {
              energyKcal: nut.energyKcal,
              energyKj: nut.energyKj,
              fat: nut.fat,
              saturatedFat: nut.saturatedFat,
              carbs: nut.carbs,
              sugars: nut.sugars,
              addedSugars: nut.addedSugars,
              protein: nut.protein,
              fibre: nut.fibre,
              salt: nut.salt,
              sodium: nut.sodium,
              fruitVegLegumePct: nut.fruitVegLegumePct,
              hasNonNutritiveSweeteners: nut.hasNonNutritiveSweeteners,
            }
          : null,
        nutritionProvenance: (nut?.provenance as NutritionProvenanceMap) ?? {},
        includeEstimates: options.includeEstimates,
        additives,
        organicCertified: product.isOrganicCertified,
        allergens,
        dataSources,
      },
      ruleSet.config as unknown as FoodRuleSetConfig,
      ruleSet.version
    );
  } else {
    const cosIng: CosmeticIngredientScoringInput[] = product.ingredients.map((pi, idx) => ({
      name: pi.ingredient?.canonicalName ?? pi.rawText,
      position: idx + 1,
      hazardClass: (pi.ingredient?.cosmeticInfo?.hazardClass as CosmeticIngredientScoringInput['hazardClass']) ?? 'UNKNOWN',
      allergenFlag: pi.ingredient?.cosmeticInfo?.allergenFlag ?? false,
      isFragranceAllergen: pi.ingredient?.cosmeticInfo?.isFragranceAllergen ?? false,
      regulatoryStatus:
        (pi.ingredient?.cosmeticInfo?.regulatoryStatus as CosmeticIngredientScoringInput['regulatoryStatus']) ?? 'UNKNOWN',
      evidenceGrade: pi.ingredient?.cosmeticInfo?.evidenceGrade ?? 'NONE',
      source: pi.ingredient?.references[0]?.reference.organization ?? null,
      contestedNote: pi.ingredient?.cosmeticInfo?.contestedNote ?? null,
    }));

    result = calculateCosmeticScore(
      {
        form: (product.productForm as CosmeticForm) ?? 'LEAVE_ON',
        ingredients: cosIng.length > 0 ? cosIng : null,
        dataSources,
      },
      ruleSet.config as unknown as CosmeticRuleSetConfig,
      ruleSet.version
    );
  }

  // Do not mutate product rows during dry-run rule set previews
  if (options.overrideRuleSet) {
    return { result, saved: null };
  }

  // Update cached completeness on product
  await prisma.product.update({
    where: { id: product.id },
    data: { dataCompleteness: result.completeness },
  });

  const saved = await prisma.analysisResult.create({
    data: {
      scanId: options.scanId ?? null,
      productId: product.id,
      ruleSetId: ruleSet.id,
      ruleSetVersion: ruleSet.version,
      totalScore: result.totalScore,
      rating: result.rating,
      subScores: result.subScores as unknown as object,
      positives: result.positives as unknown as object,
      concerns: result.concerns as unknown as object,
      missingInfo: result.missingInfo as unknown as object,
      overrides: result.overrides as unknown as object,
      allergenNotices: result.allergenNotices as unknown as object,
      explanation: result.explanation,
      calculationSteps: result.calculationSteps as unknown as object,
      dataSources: result.dataSources as unknown as object,
      completeness: result.completeness,
      includeEstimates: Boolean(options.includeEstimates),
    },
  });

  return { result, saved };
}
