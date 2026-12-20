import { describe, expect, it } from 'vitest';
import { SCORE_DISCLAIMER } from '../constants/index.js';
import {
  calculateCosmeticScore,
  calculateFoodScore,
  computeNutriScore2023,
  DEFAULT_COSMETIC_RULE_CONFIG,
  DEFAULT_FOOD_RULE_CONFIG,
} from '../scoring/index.js';
import {
  filterNutritionForScoring,
  normalizeNutritionUnits,
  saltToSodium,
  sodiumToSalt,
} from '../nutrition/index.js';

describe('Nutrition unit conversions & provenance', () => {
  it('converts salt = sodium * 2.5 consistently', () => {
    expect(sodiumToSalt(0.4)).toBe(1);
    expect(saltToSodium(1)).toBe(0.4);
  });

  it('derives missing paired units without inventing unrelated nutrients', () => {
    const { values, provenance } = normalizeNutritionUnits(
      { energyKcal: 200, sodium: 0.4 },
      { energyKcal: 'label_ocr_confirmed', sodium: 'label_ocr_confirmed' }
    );
    expect(values.energyKj).toBeCloseTo(836.8, 1);
    expect(values.salt).toBe(1);
    expect(values.sugars).toBeUndefined();
    expect(provenance.salt).toBe('label_ocr_confirmed');
  });

  it('strips estimated nutrition fields unless opted in', () => {
    const { values, excludedFields } = filterNutritionForScoring(
      { energyKcal: 200, sugars: 10, saturatedFat: 2, salt: 0.5 },
      {
        energyKcal: 'database',
        sugars: 'estimate',
        saturatedFat: 'database',
        salt: 'database',
      },
      false
    );
    expect(values.sugars).toBeNull();
    expect(excludedFields).toEqual(['sugars']);
  });
});

describe('Nutri-Score 2023 algorithm', () => {
  it('assigns Grade A and 100 to plain water', () => {
    const res = computeNutriScore2023({}, 'BEVERAGE', { isPlainWater: true });
    expect(res?.grade).toBe('A');
    expect(res?.subScore0To100).toBe(100);
  });

  it('applies +4 non-nutritive sweetener penalty on beverages', () => {
    const withoutNns = computeNutriScore2023(
      { energyKj: 10, saturatedFat: 0, sugars: 0, salt: 0, hasNonNutritiveSweeteners: false },
      'BEVERAGE'
    )!;
    const withNns = computeNutriScore2023(
      { energyKj: 10, saturatedFat: 0, sugars: 0, salt: 0, hasNonNutritiveSweeteners: true },
      'BEVERAGE'
    )!;
    expect(withNns.rawPoints - withoutNns.rawPoints).toBe(4);
    expect(withNns.subScore0To100).toBeLessThan(withoutNns.subScore0To100);
  });

  it('returns null when core nutrition fields are missing (no imputation)', () => {
    const res = computeNutriScore2023({ energyKcal: 250, sugars: 12 }, 'GENERAL');
    expect(res).toBeNull();
  });

  it('exempts cheese from the N >= 11 protein cap', () => {
    const dairy = {
      energyKj: 1600,
      saturatedFat: 18,
      sugars: 0.5,
      salt: 1.8,
      protein: 24,
      fibre: 0,
    };
    const asGeneral = computeNutriScore2023(dairy, 'GENERAL')!;
    const asCheese = computeNutriScore2023(dairy, 'CHEESE')!;
    expect(asGeneral.breakdown.proteinPts).toBe(0);
    expect(asCheese.breakdown.proteinPts).toBeLessThan(0);
  });
});

describe('Food scoring engine', () => {
  it('redistributes weights so effective weights sum to 1 when organic is unverified', () => {
    const result = calculateFoodScore({
      categoryVariant: 'GENERAL',
      nutrition: { energyKcal: 120, saturatedFat: 0.5, sugars: 2, salt: 0.2, fibre: 5, protein: 9 },
      additives: [],
      organicCertified: null,
    });
    const weightSum = result.subScores.reduce((acc, s) => acc + s.effectiveWeight, 0);
    expect(weightSum).toBeCloseTo(1, 3);
    expect(result.completeness).toBe(1);
    expect(result.totalScore).toBeGreaterThanOrEqual(75);
    expect(result.rating).toBe('EXCELLENT');
    expect(result.disclaimer).toBe(SCORE_DISCLAIMER);
  });

  it('stays monotonic: increasing sugar never increases the score', () => {
    let prev = 100;
    for (const sugars of [0, 5, 12, 20, 35, 55]) {
      const r = calculateFoodScore({
        categoryVariant: 'GENERAL',
        nutrition: { energyKcal: 250, saturatedFat: 2, sugars, salt: 0.5, fibre: 2, protein: 5 },
        additives: [],
      });
      expect(r.totalScore).not.toBeNull();
      expect(r.totalScore!).toBeLessThanOrEqual(prev);
      expect(r.totalScore!).toBeGreaterThanOrEqual(0);
      expect(r.totalScore!).toBeLessThanOrEqual(100);
      prev = r.totalScore!;
    }
  });

  it('caps rating at POOR when a HIGH-risk additive is present', () => {
    const result = calculateFoodScore(
      {
        categoryVariant: 'GENERAL',
        nutrition: { energyKcal: 100, saturatedFat: 0.5, sugars: 1, salt: 0.1, fibre: 6, protein: 10 },
        additives: [
          {
            code: 'E171',
            name: 'Titanium dioxide',
            riskLevel: 'HIGH',
            evidenceGrade: 'STRONG',
            source: 'EFSA 2021',
          },
        ],
      },
      DEFAULT_FOOD_RULE_CONFIG
    );
    expect(result.rating === 'POOR' || result.rating === 'BAD').toBe(true);
  });

  it('flags UNKNOWN additives without silently penalizing them', () => {
    const base = calculateFoodScore({
      categoryVariant: 'GENERAL',
      nutrition: { energyKcal: 150, saturatedFat: 1, sugars: 4, salt: 0.3 },
      additives: [],
    });
    const withUnknown = calculateFoodScore({
      categoryVariant: 'GENERAL',
      nutrition: { energyKcal: 150, saturatedFat: 1, sugars: 4, salt: 0.3 },
      additives: [{ code: 'E999', name: 'Unclassified additive', riskLevel: 'UNKNOWN' }],
    });
    expect(withUnknown.totalScore).toBe(base.totalScore);
    expect(withUnknown.missingInfo.some((m) => m.includes('E999'))).toBe(true);
  });

  it('returns INSUFFICIENT_DATA when neither nutrition nor additives are available', () => {
    const result = calculateFoodScore({
      categoryVariant: 'GENERAL',
      nutrition: null,
      additives: null,
    });
    expect(result.totalScore).toBeNull();
    expect(result.rating).toBe('INSUFFICIENT_DATA');
  });

  it('excludes estimated nutrition fields from score by default', () => {
    const res = calculateFoodScore({
      categoryVariant: 'GENERAL',
      nutrition: { energyKcal: 200, saturatedFat: 2, sugars: 8, salt: 0.5 },
      nutritionProvenance: {
        energyKcal: 'database',
        saturatedFat: 'database',
        sugars: 'estimate',
        salt: 'database',
      },
      additives: [],
      includeEstimates: false,
    });
    // Nutrition sub-score is excluded because sugars was an estimate
    const nutSub = res.subScores.find((s) => s.key === 'nutrition');
    expect(nutSub?.rawScore).toBeNull();
    expect(res.rating).toBe('INSUFFICIENT_DATA');
  });
});

describe('Cosmetic scoring engine', () => {
  it('weights rinse-off exposure lower than leave-on for identical hazards', () => {
    const ingredients = [
      {
        name: 'Aqua',
        position: 1,
        hazardClass: 'NONE' as const,
        evidenceGrade: 'STRONG' as const,
      },
      {
        name: 'Sodium Lauryl Sulfate',
        position: 2,
        hazardClass: 'MODERATE' as const,
        evidenceGrade: 'STRONG' as const,
        source: 'CIR',
      },
      {
        name: 'Glycerin',
        position: 3,
        hazardClass: 'NONE' as const,
        evidenceGrade: 'STRONG' as const,
      },
    ];
    const rinseOff = calculateCosmeticScore(
      { form: 'RINSE_OFF', ingredients },
      DEFAULT_COSMETIC_RULE_CONFIG
    );
    const leaveOn = calculateCosmeticScore(
      { form: 'LEAVE_ON', ingredients },
      DEFAULT_COSMETIC_RULE_CONFIG
    );
    expect(rinseOff.totalScore!).toBeGreaterThan(leaveOn.totalScore!);
  });

  it('caps banned cosmetic ingredients at BAD', () => {
    const result = calculateCosmeticScore({
      form: 'LEAVE_ON',
      ingredients: [
        { name: 'Aqua', position: 1, hazardClass: 'NONE', evidenceGrade: 'STRONG' },
        {
          name: 'Hydroquinone',
          position: 2,
          hazardClass: 'HIGH',
          regulatoryStatus: 'BANNED',
          evidenceGrade: 'STRONG',
          source: 'EU Annex II',
        },
      ],
    });
    expect(result.rating).toBe('BAD');
    expect(result.overrides.some((o) => o.code === 'BANNED_INGREDIENT_CAP')).toBe(true);
  });

  it('labels contested ingredients neutrally as DEBATED and lists fragrance allergens separately', () => {
    const res = calculateCosmeticScore({
      form: 'LEAVE_ON',
      ingredients: [
        { name: 'Aqua', position: 1, hazardClass: 'NONE', evidenceGrade: 'STRONG' },
        { name: 'Linalool', position: 2, hazardClass: 'LOW', isFragranceAllergen: true, evidenceGrade: 'STRONG' },
        { name: 'Phenoxyethanol', position: 3, hazardClass: 'DEBATED', evidenceGrade: 'CONFLICTING' },
      ],
    });
    expect(res.allergenNotices.some((a) => a.includes('Linalool'))).toBe(true);
    expect(res.concerns.some((c) => c.tag === 'DEBATED')).toBe(true);
  });
});
