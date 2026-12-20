import { RATING_BANDS, RatingCategory, SCORE_DISCLAIMER } from '../constants/index.js';
import { filterNutritionForScoring } from '../nutrition/index.js';
import { DEFAULT_FOOD_RULE_CONFIG, DEFAULT_FOOD_RULE_SET_VERSION } from './defaults.js';
import { computeNutriScore2023 } from './nutriscore2023.js';
import {
  FoodRuleSetConfig,
  FoodScoringInput,
  OverrideApplied,
  ScoreCalculationResult,
  ScoreFactor,
  SubScoreDetail,
} from './types.js';

const RATING_ORDER: RatingCategory[] = ['BAD', 'POOR', 'GOOD', 'EXCELLENT'];

function scoreToRating(score: number, t: FoodRuleSetConfig['ratingThresholds']): RatingCategory {
  if (score >= t.excellent) return 'EXCELLENT';
  if (score >= t.good) return 'GOOD';
  if (score >= t.poor) return 'POOR';
  return 'BAD';
}

function capRating(current: RatingCategory, maxAllowed: RatingCategory): RatingCategory {
  const cIdx = RATING_ORDER.indexOf(current);
  const mIdx = RATING_ORDER.indexOf(maxAllowed);
  if (cIdx === -1 || mIdx === -1) return current;
  return cIdx > mIdx ? maxAllowed : current;
}

/**
 * Pure, deterministic AROGYA food scoring engine (0–100).
 * Zero I/O. Never imputes missing nutrition or additive data.
 */
export function calculateFoodScore(
  input: FoodScoringInput,
  config: FoodRuleSetConfig = DEFAULT_FOOD_RULE_CONFIG,
  ruleSetVersion: string = DEFAULT_FOOD_RULE_SET_VERSION
): ScoreCalculationResult {
  const positives: ScoreFactor[] = [];
  const concerns: ScoreFactor[] = [];
  const missingInfo: string[] = [];
  const overrides: OverrideApplied[] = [];
  const calculationSteps: string[] = [];
  const dataSources = new Set<string>(input.dataSources ?? []);

  // 1. Nutritional quality component (2023 Nutri-Score basis)
  let nutritionSubScore: number | null = null;
  let nutritionDetails: Record<string, unknown> | undefined;

  if (input.nutrition) {
    const { values: eligibleNutrition, excludedFields } = filterNutritionForScoring(
      input.nutrition,
      input.nutritionProvenance ?? {},
      Boolean(input.includeEstimates)
    );
    if (excludedFields.length > 0) {
      missingInfo.push(
        `Excluded estimated nutrition field(s) from score: ${excludedFields.join(', ')}`
      );
    }

    const ns = computeNutriScore2023(eligibleNutrition, input.categoryVariant, {
      isPlainWater: input.isPlainWater,
    });
    if (ns) {
      nutritionSubScore = ns.subScore0To100;
      nutritionDetails = {
        nutriScoreGrade: ns.grade,
        nutriScoreRawPoints: ns.rawPoints,
        negativePoints: ns.negativePoints,
        positivePoints: ns.positivePoints,
        variant: ns.variant,
        breakdown: ns.breakdown,
      };
      dataSources.add('Nutri-Score 2023 updated algorithm');
      calculationSteps.push(
        `Nutrition (60% of score): ${nutritionSubScore}/100 — based on calories, sugar, saturated fat, salt, fibre & protein per 100 g (Nutri-Score 2023 Grade ${ns.grade}).`
      );

      if (eligibleNutrition.energyKcal != null) {
        if (eligibleNutrition.energyKcal >= 450) {
          concerns.push({
            id: 'high-calories',
            label: 'High in calories',
            detail: `${eligibleNutrition.energyKcal} kcal per 100 g/ml`,
            impact: -10,
            tag: 'HIGH',
          });
        } else if (eligibleNutrition.energyKcal <= 120) {
          positives.push({
            id: 'low-calories',
            label: 'Low in calories',
            detail: `${eligibleNutrition.energyKcal} kcal per 100 g/ml`,
            impact: 8,
            tag: 'LOW',
          });
        }
      }

      if (eligibleNutrition.fat != null) {
        if (eligibleNutrition.fat >= 20) {
          concerns.push({
            id: 'high-fat',
            label: 'High in fat',
            detail: `${eligibleNutrition.fat} g fat per 100 g/ml`,
            impact: -8,
            tag: 'HIGH',
          });
        } else if (eligibleNutrition.fat <= 3) {
          positives.push({
            id: 'low-fat',
            label: 'Low fat',
            detail: `${eligibleNutrition.fat} g fat per 100 g/ml`,
            impact: 6,
            tag: 'LOW',
          });
        }
      }

      if (eligibleNutrition.sugars != null) {
        if (eligibleNutrition.sugars <= 5) {
          positives.push({
            id: 'low-sugar',
            label: 'Low sugar',
            detail: `${eligibleNutrition.sugars} g sugars per 100 g/ml`,
            impact: 10,
            tag: 'LOW',
          });
        } else if (eligibleNutrition.sugars >= 15) {
          concerns.push({
            id: 'high-sugar',
            label: 'High sugar content',
            detail: `${eligibleNutrition.sugars} g sugars per 100 g/ml`,
            impact: -15,
            tag: 'HIGH',
          });
        } else if (eligibleNutrition.sugars >= 10) {
          concerns.push({
            id: 'mod-sugar',
            label: 'Moderate sugar',
            detail: `${eligibleNutrition.sugars} g sugars per 100 g/ml`,
            impact: -6,
            tag: 'MODERATE',
          });
        }
      }

      if (eligibleNutrition.saturatedFat != null) {
        if (eligibleNutrition.saturatedFat <= 1.5) {
          positives.push({
            id: 'low-sat-fat',
            label: 'Low saturated fat',
            detail: `${eligibleNutrition.saturatedFat} g saturated fat per 100 g/ml`,
            impact: 8,
            tag: 'LOW',
          });
        } else if (eligibleNutrition.saturatedFat >= 5) {
          concerns.push({
            id: 'high-sat-fat',
            label: 'High in saturated fat',
            detail: `${eligibleNutrition.saturatedFat} g saturated fat per 100 g/ml`,
            impact: -12,
            tag: 'HIGH',
          });
        } else if (eligibleNutrition.saturatedFat >= 2.5) {
          concerns.push({
            id: 'mod-sat-fat',
            label: 'Moderate saturated fat',
            detail: `${eligibleNutrition.saturatedFat} g saturated fat per 100 g/ml`,
            impact: -5,
            tag: 'MODERATE',
          });
        }
      }

      if (eligibleNutrition.salt != null) {
        if (eligibleNutrition.salt >= 1.5) {
          concerns.push({
            id: 'high-salt',
            label: 'Too much salt',
            detail: `${eligibleNutrition.salt} g salt (${Math.round((eligibleNutrition.salt / 2.5) * 1000)} mg sodium) per 100 g/ml`,
            impact: -12,
            tag: 'HIGH',
          });
        } else if (eligibleNutrition.salt >= 0.9) {
          concerns.push({
            id: 'mod-salt',
            label: 'Moderate salt',
            detail: `${eligibleNutrition.salt} g salt (${Math.round((eligibleNutrition.salt / 2.5) * 1000)} mg sodium) per 100 g/ml`,
            impact: -5,
            tag: 'MODERATE',
          });
        } else if (eligibleNutrition.salt <= 0.3) {
          positives.push({
            id: 'low-salt',
            label: 'Low salt',
            detail: `${eligibleNutrition.salt} g salt per 100 g/ml`,
            impact: 6,
            tag: 'LOW',
          });
        }
      }

      if (eligibleNutrition.fibre != null) {
        if (eligibleNutrition.fibre >= 3) {
          positives.push({
            id: 'good-fibre',
            label: 'Source of fibre',
            detail: `${eligibleNutrition.fibre} g fibre per 100 g/ml`,
            impact: 10,
            tag: 'GOOD',
          });
        } else if (
          (eligibleNutrition.carbs ?? 0) >= 10 ||
          ((eligibleNutrition.energyKcal ?? 0) >= 200 && eligibleNutrition.carbs == null)
        ) {
          if (eligibleNutrition.fibre === 0) {
            concerns.push({
              id: 'no-fibre',
              label: 'No fibre',
              detail: '0 g fibre per 100 g/ml',
              impact: -3,
              tag: 'LOW',
            });
          } else if (eligibleNutrition.fibre < 1.5) {
            concerns.push({
              id: 'low-fibre',
              label: 'Low fibre',
              detail: `${eligibleNutrition.fibre} g fibre per 100 g/ml`,
              impact: -2,
              tag: 'LOW',
            });
          }
        }
      }

      if (eligibleNutrition.protein != null) {
        if (eligibleNutrition.protein >= 8) {
          positives.push({
            id: 'good-protein',
            label: 'Good protein content',
            detail: `${eligibleNutrition.protein} g protein per 100 g/ml`,
            impact: 8,
            tag: 'GOOD',
          });
        } else if (eligibleNutrition.protein >= 5) {
          positives.push({
            id: 'some-protein',
            label: 'Moderate protein',
            detail: `${eligibleNutrition.protein} g protein per 100 g/ml`,
            impact: 4,
            tag: 'OK',
          });
        }
      }

      if (ns.fieldsMissing.length > 0) {
        missingInfo.push(`Optional nutrition fields not declared: ${ns.fieldsMissing.join(', ')}`);
      }
    } else {
      missingInfo.push(
        'Core nutrition values (energy, sugars, saturated fat, salt/sodium) are incomplete'
      );
    }
  } else {
    missingInfo.push('Nutrition table is missing');
  }

  // 2. Additives component
  let additivesSubScore: number | null = null;
  let additivesDetails: Record<string, unknown> | undefined;
  let hasHighRiskAdditive = false;
  let highRiskSource: string | undefined;

  if (input.additives !== null && input.additives !== undefined) {
    let lowPenalty = 0;
    let modPenalty = 0;
    let highPenalty = 0;
    let unknownCount = 0;

    for (const add of input.additives) {
      if (add.source) dataSources.add(add.source);
      if (add.riskLevel === 'LOW') {
        lowPenalty += config.additivePenalties.LOW;
        concerns.push({
          id: `additive-${add.code}`,
          label: `${add.code} (${add.name})`,
          detail: `Low-risk additive${add.functionClass ? ` (${add.functionClass})` : ''} — limited concern at typical intake`,
          impact: -config.additivePenalties.LOW,
          source: add.source ?? undefined,
          evidenceGrade: add.evidenceGrade,
          tag: 'LOW RISK',
        });
      } else if (add.riskLevel === 'MODERATE') {
        modPenalty += config.additivePenalties.MODERATE;
        concerns.push({
          id: `additive-${add.code}`,
          label: `${add.code} (${add.name})`,
          detail: `Moderate-concern additive${add.functionClass ? ` (${add.functionClass})` : ''}`,
          impact: -config.additivePenalties.MODERATE,
          source: add.source ?? undefined,
          evidenceGrade: add.evidenceGrade,
          tag: 'MODERATE',
        });
      } else if (add.riskLevel === 'HIGH') {
        hasHighRiskAdditive = true;
        highRiskSource = highRiskSource ?? add.source ?? undefined;
        highPenalty += config.additivePenalties.HIGH;
        concerns.push({
          id: `additive-${add.code}`,
          label: `${add.code} (${add.name})`,
          detail: `High-concern additive${add.functionClass ? ` (${add.functionClass})` : ''}`,
          impact: -config.additivePenalties.HIGH,
          source: add.source ?? undefined,
          evidenceGrade: add.evidenceGrade,
          tag: 'HIGH',
        });
      } else if (add.riskLevel === 'UNKNOWN') {
        unknownCount++;
        missingInfo.push(
          `Additive ${add.code} (${add.name}) has UNKNOWN risk status and was not silently penalized`
        );
      }
    }

    const cappedLow = Math.min(lowPenalty, config.additivePenalties.maxLowTotalPenalty);
    const cappedMod = Math.min(modPenalty, config.additivePenalties.maxModerateTotalPenalty);
    const totalPenalty = cappedLow + cappedMod + highPenalty;
    additivesSubScore = Math.max(0, Math.min(100, 100 - totalPenalty));
    additivesDetails = {
      totalAdditives: input.additives.length,
      cappedLowPenalty: cappedLow,
      cappedModeratePenalty: cappedMod,
      highPenalty,
      unknownCount,
    };

    if (input.additives.length === 0) {
      positives.push({
        id: 'no-additives',
        label: 'No flagged additives',
        detail: 'No E/INS additives detected in the ingredient list',
        impact: 10,
      });
    }
    const safeAdditiveCount = input.additives.filter((a) => a.riskLevel === 'NONE').length;
    const flaggedCount = input.additives.length - safeAdditiveCount;
    calculationSteps.push(
      input.additives.length === 0
        ? 'Additives (30% of score): 100/100 — no food additives found.'
        : flaggedCount === 0
        ? `Additives (30% of score): 100/100 — ${safeAdditiveCount} safe additive${safeAdditiveCount === 1 ? '' : 's'} found (${input.additives.map((a) => `${a.name} / ${a.code}`).join(', ')}), no penalty.`
        : `Additives (30% of score): ${additivesSubScore}/100 — ${flaggedCount} additive${flaggedCount === 1 ? '' : 's'} with concerns deducted points.`
    );
  } else {
    missingInfo.push('Ingredient / additive list is missing');
  }

  // 3. Verified organic component (FSSAI Jaivik Bharat / India Organic / PGS-India — only when verified true)
  const includeOrganic = input.organicCertified === true;
  const organicSubScore = includeOrganic ? 100 : null;
  if (includeOrganic) {
    positives.push({
      id: 'organic-certified',
      label: 'Certified organic (Jaivik Bharat / India Organic)',
      detail: 'Verified organic certification logo (FSSAI Jaivik Bharat, NPOP / India Organic, or PGS-India) confirmed',
      impact: 10,
      tag: 'CERTIFIED',
    });
    calculationSteps.push('Organic (Jaivik Bharat / India Organic): verified → 100/100.');
  } else {
    calculationSteps.push(
      'Organic (Jaivik Bharat / India Organic): not certified or unverified → excluded and weight redistributed proportionally.'
    );
  }

  // Build sub-scores & redistribute weights proportionally
  const rawSubScores: Array<{
    key: string;
    label: string;
    rawScore: number | null;
    configuredWeight: number;
    basis: string;
    details?: Record<string, unknown>;
  }> = [
    {
      key: 'nutrition',
      label: 'Nutritional quality',
      rawScore: nutritionSubScore,
      configuredWeight: config.weights.nutrition,
      basis: '2023 Nutri-Score updated algorithm (AROGYA 60% default weight)',
      details: nutritionDetails,
    },
    {
      key: 'additives',
      label: 'Additives',
      rawScore: additivesSubScore,
      configuredWeight: config.weights.additives,
      basis: 'Risk-level penalty table with caps (EFSA/JECFA/FSSAI hierarchy)',
      details: additivesDetails,
    },
    {
      key: 'organic',
      label: 'Organic (Jaivik Bharat)',
      rawScore: organicSubScore,
      configuredWeight: config.weights.organic,
      basis: 'FSSAI Jaivik Bharat / NPOP India Organic / PGS-India (excluded unless verified)',
    },
  ];

  const activeWeightSum = rawSubScores.reduce(
    (sum, s) => (s.rawScore !== null ? sum + s.configuredWeight : sum),
    0
  );

  // Completeness reflects proportion of non-optional core weights present
  const coreWeightDenominator = config.weights.nutrition + config.weights.additives;
  const coreWeightPresent =
    (nutritionSubScore !== null ? config.weights.nutrition : 0) +
    (additivesSubScore !== null ? config.weights.additives : 0);
  const completeness =
    coreWeightDenominator > 0
      ? Math.round((coreWeightPresent / coreWeightDenominator) * 100) / 100
      : 0;

  const subScores: SubScoreDetail[] = rawSubScores.map((s) => {
    const available = s.rawScore !== null && activeWeightSum > 0;
    const effectiveWeight = available ? s.configuredWeight / activeWeightSum : 0;
    return {
      key: s.key,
      label: s.label,
      rawScore: s.rawScore,
      configuredWeight: s.configuredWeight,
      effectiveWeight: Math.round(effectiveWeight * 10000) / 10000,
      weightedContribution:
        available && s.rawScore !== null
          ? Math.round(s.rawScore * effectiveWeight * 10) / 10
          : null,
      available,
      basis: s.basis,
      details: s.details,
    };
  });

  if (completeness < config.minCompleteness || activeWeightSum <= 0) {
    return {
      type: 'FOOD',
      ruleSetVersion,
      totalScore: null,
      rating: 'INSUFFICIENT_DATA',
      ratingLabel: RATING_BANDS.INSUFFICIENT_DATA.label,
      completeness,
      subScores,
      positives,
      concerns,
      missingInfo,
      overrides,
      allergenNotices: input.allergens ?? [],
      explanation:
        'There is not enough verified nutrition or ingredient data to compute a reliable food score.',
      dataSources: Array.from(dataSources),
      disclaimer: SCORE_DISCLAIMER,
      calculationSteps,
    };
  }

  const rawTotal = subScores.reduce(
    (sum, s) => (s.weightedContribution !== null ? sum + s.weightedContribution : sum),
    0
  );
  const totalScore = Math.max(0, Math.min(100, Math.round(rawTotal)));
  let rating = scoreToRating(totalScore, config.ratingThresholds);

  if (hasHighRiskAdditive && config.overrides.highRiskAdditiveCap) {
    const capped = capRating(rating, config.overrides.highRiskAdditiveCap);
    if (capped !== rating) {
      overrides.push({
        code: 'HIGH_RISK_ADDITIVE_CAP',
        reason: 'Contains at least one additive flagged as high concern by configured authorities.',
        cappedRating: capped,
        source: highRiskSource,
      });
      rating = capped;
      calculationSteps.push(
        `Override applied: rating capped at ${RATING_BANDS[capped].label} due to high-concern additive.`
      );
    }
  }

  calculationSteps.push(
    `Final weighted score = ${totalScore}/100 → ${RATING_BANDS[rating].label} (completeness ${Math.round(
      completeness * 100
    )}%).`
  );

  const summaryBits = concerns.slice(0, 2).map((c) => c.label.toLowerCase());
  const advice =
    rating === 'EXCELLENT'
      ? 'Great everyday choice.'
      : rating === 'GOOD'
      ? 'Good option for regular use.'
      : rating === 'POOR'
      ? summaryBits.length > 0
        ? `Best eaten occasionally (${summaryBits.join(', ')}).`
        : 'Best eaten occasionally.'
      : summaryBits.length > 0
      ? `Limit this item (${summaryBits.join(', ')}).`
      : 'Best to avoid or swap for a better option.';

  return {
    type: 'FOOD',
    ruleSetVersion,
    totalScore,
    rating,
    ratingLabel: RATING_BANDS[rating].label,
    completeness,
    subScores,
    positives,
    concerns,
    missingInfo,
    overrides,
    allergenNotices: input.allergens ?? [],
    explanation: `${totalScore}/100 — ${RATING_BANDS[rating].label}. ${advice}`,
    dataSources: Array.from(dataSources),
    disclaimer: SCORE_DISCLAIMER,
    calculationSteps,
  };
}
