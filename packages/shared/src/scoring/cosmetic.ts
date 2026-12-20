import { RATING_BANDS, RatingCategory, SCORE_DISCLAIMER } from '../constants/index.js';
import { DEFAULT_COSMETIC_RULE_CONFIG, DEFAULT_COSMETIC_RULE_SET_VERSION } from './defaults.js';
import {
  CosmeticRuleSetConfig,
  CosmeticScoringInput,
  OverrideApplied,
  ScoreCalculationResult,
  ScoreFactor,
  SubScoreDetail,
} from './types.js';

const RATING_ORDER: RatingCategory[] = ['BAD', 'POOR', 'GOOD', 'EXCELLENT'];

function scoreToRating(
  score: number,
  t: CosmeticRuleSetConfig['ratingThresholds']
): RatingCategory {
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
 * Pure, deterministic AROGYA cosmetic scoring engine (0–100).
 * Completely separate from food nutrition scoring.
 * Distinguishes hazard from exposure-weighted risk and treats contested evidence neutrally.
 */
export function calculateCosmeticScore(
  input: CosmeticScoringInput,
  config: CosmeticRuleSetConfig = DEFAULT_COSMETIC_RULE_CONFIG,
  ruleSetVersion: string = DEFAULT_COSMETIC_RULE_SET_VERSION
): ScoreCalculationResult {
  const positives: ScoreFactor[] = [];
  const concerns: ScoreFactor[] = [];
  const missingInfo: string[] = [];
  const overrides: OverrideApplied[] = [];
  const allergenNotices = new Set<string>();
  const dataSources = new Set<string>(input.dataSources ?? []);
  const calculationSteps: string[] = [];

  if (!input.ingredients || input.ingredients.length === 0) {
    return {
      type: 'COSMETIC',
      ruleSetVersion,
      totalScore: null,
      rating: 'INSUFFICIENT_DATA',
      ratingLabel: RATING_BANDS.INSUFFICIENT_DATA.label,
      completeness: 0,
      subScores: [],
      positives,
      concerns,
      missingInfo: ['Cosmetic INCI ingredient list is missing or empty'],
      overrides,
      allergenNotices: [],
      explanation: 'Cannot calculate a cosmetic score without an ingredient list.',
      dataSources: Array.from(dataSources),
      disclaimer: SCORE_DISCLAIMER,
      calculationSteps: ['No ingredients provided → Insufficient data.'],
    };
  }

  const totalCount = input.ingredients.length;
  const exposureMult = config.exposureMultipliers[input.form] ?? 1.0;

  let hazardPenaltySum = 0;
  let regulatoryPenaltySum = 0;
  let knownCount = 0;
  let hasBanned = false;
  let bannedSource: string | undefined;

  calculationSteps.push(
    `Formulation context: ${input.form} (exposure multiplier ${exposureMult}×).`
  );

  for (const ing of input.ingredients) {
    if (ing.source) dataSources.add(ing.source);
    if (ing.allergenFlag || ing.isFragranceAllergen) {
      allergenNotices.add(
        ing.isFragranceAllergen ? `${ing.name} (fragrance allergen)` : ing.name
      );
    }

    // Position proxy (top/middle/bottom third)
    const relPos = ing.position / totalCount;
    const posMult =
      relPos <= 0.34
        ? config.positionWeighting.topThirdMultiplier
        : relPos <= 0.67
        ? config.positionWeighting.middleThirdMultiplier
        : config.positionWeighting.bottomThirdMultiplier;

    const evMult = config.evidenceMultipliers[ing.evidenceGrade] ?? 0;

    if (ing.hazardClass !== 'UNKNOWN') {
      knownCount++;
    }

    if (ing.hazardClass === 'DEBATED') {
      concerns.push({
        id: `cos-debated-${ing.position}`,
        label: ing.name,
        detail:
          ing.contestedNote ??
          'Evidence is debated or conflicting. Concentration is unknown from label alone.',
        impact: -Math.round(config.hazardPenalties.LOW * evMult * exposureMult),
        source: ing.source ?? undefined,
        evidenceGrade: 'CONFLICTING',
        tag: 'DEBATED',
      });
      hazardPenaltySum += config.hazardPenalties.LOW * evMult * posMult;
    } else if (ing.hazardClass === 'LOW' || ing.hazardClass === 'MODERATE' || ing.hazardClass === 'HIGH') {
      const base = config.hazardPenalties[ing.hazardClass];
      const weighted = base * evMult * posMult;
      hazardPenaltySum += weighted;

      if (ing.hazardClass === 'MODERATE' || ing.hazardClass === 'HIGH') {
        concerns.push({
          id: `cos-haz-${ing.position}`,
          label: ing.name,
          detail: `${ing.hazardClass} intrinsic hazard class (evidence: ${ing.evidenceGrade}; exact concentration unknown from label)`,
          impact: -Math.round(weighted * exposureMult),
          source: ing.source ?? undefined,
          evidenceGrade: ing.evidenceGrade,
          tag: ing.hazardClass,
        });
      }
    } else {
      missingInfo.push(`No hazard record on file for "${ing.name}"`);
    }

    if (ing.regulatoryStatus === 'RESTRICTED') {
      regulatoryPenaltySum += config.regulatoryPenalties.RESTRICTED;
      concerns.push({
        id: `cos-reg-${ing.position}`,
        label: `${ing.name} (restricted)`,
        detail:
          ing.regulatoryNote ??
          'Subject to concentration or use restrictions (EU Annex III–VI / BIS / CDSCO).',
        impact: -config.regulatoryPenalties.RESTRICTED,
        source: ing.source ?? undefined,
        evidenceGrade: ing.evidenceGrade,
        tag: 'RESTRICTED',
      });
    } else if (ing.regulatoryStatus === 'BANNED') {
      hasBanned = true;
      bannedSource = bannedSource ?? ing.source ?? undefined;
      regulatoryPenaltySum += config.regulatoryPenalties.BANNED;
      concerns.push({
        id: `cos-ban-${ing.position}`,
        label: `${ing.name} (banned/prohibited)`,
        detail:
          ing.regulatoryNote ??
          'Listed as prohibited in configured cosmetic regulatory annexes (EU / BIS / CDSCO).',
        impact: -config.regulatoryPenalties.BANNED,
        source: ing.source ?? undefined,
        evidenceGrade: ing.evidenceGrade,
        tag: 'BANNED',
      });
    }
  }

  const hazardSubScore = Math.max(0, Math.min(100, Math.round(100 - hazardPenaltySum)));
  const regulatorySubScore = Math.max(0, Math.min(100, Math.round(100 - regulatoryPenaltySum)));
  const exposureAdjustedPenalty = hazardPenaltySum * exposureMult;
  const exposureSubScore = Math.max(0, Math.min(100, Math.round(100 - exposureAdjustedPenalty)));

  const completeness = Math.round((knownCount / totalCount) * 100) / 100;

  const subScores: SubScoreDetail[] = [
    {
      key: 'hazardEvidence',
      label: 'Ingredient hazard evidence',
      rawScore: hazardSubScore,
      configuredWeight: config.weights.hazardEvidence,
      effectiveWeight: config.weights.hazardEvidence,
      weightedContribution: Math.round(hazardSubScore * config.weights.hazardEvidence * 10) / 10,
      available: true,
      basis: 'Weighted by SCCS/CIR/IARC/EU CosIng evidence strength & list position proxy',
    },
    {
      key: 'regulatoryStatus',
      label: 'Regulatory status',
      rawScore: regulatorySubScore,
      configuredWeight: config.weights.regulatoryStatus,
      effectiveWeight: config.weights.regulatoryStatus,
      weightedContribution:
        Math.round(regulatorySubScore * config.weights.regulatoryStatus * 10) / 10,
      available: true,
      basis: 'EU Annex restrictions and India (BIS / CDSCO) status',
    },
    {
      key: 'exposureContext',
      label: 'Exposure & formulation context',
      rawScore: exposureSubScore,
      configuredWeight: config.weights.exposureContext,
      effectiveWeight: config.weights.exposureContext,
      weightedContribution: Math.round(exposureSubScore * config.weights.exposureContext * 10) / 10,
      available: true,
      basis: `Adjusted for ${input.form} exposure (${exposureMult}× multiplier)`,
    },
  ];

  if (completeness < config.minCompleteness) {
    return {
      type: 'COSMETIC',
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
      allergenNotices: Array.from(allergenNotices),
      explanation: `Only ${Math.round(completeness * 100)}% of ingredients have documented hazard records, below the ${Math.round(
        config.minCompleteness * 100
      )}% minimum required for scoring.`,
      dataSources: Array.from(dataSources),
      disclaimer: SCORE_DISCLAIMER,
      calculationSteps,
    };
  }

  const totalScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        subScores.reduce((sum, s) => sum + (s.weightedContribution ?? 0), 0)
      )
    )
  );
  let rating = scoreToRating(totalScore, config.ratingThresholds);

  if (hasBanned && config.overrides.bannedIngredientCap) {
    const capped = capRating(rating, config.overrides.bannedIngredientCap);
    if (capped !== rating) {
      overrides.push({
        code: 'BANNED_INGREDIENT_CAP',
        reason: 'Contains an ingredient listed as prohibited in configured cosmetic regulations.',
        cappedRating: capped,
        source: bannedSource,
      });
      rating = capped;
    }
  }

  if (allergenNotices.size === 0) {
    positives.push({
      id: 'no-listed-allergens',
      label: 'No flagged allergens listed',
      detail: 'No declared fragrance allergens or flagged sensitizers matched in our knowledge base.',
      impact: 5,
    });
  }

  if (hazardSubScore >= 85 && !hasBanned) {
    positives.push({
      id: 'low-hazard-profile',
      label: 'Low documented hazard profile',
      detail: 'Ingredients checked have low or no documented concern at typical cosmetic use.',
      impact: 10,
    });
  }

  calculationSteps.push(
    `Hazard: ${hazardSubScore}/100, Regulatory: ${regulatorySubScore}/100, Exposure: ${exposureSubScore}/100 → Final ${totalScore}/100 (${RATING_BANDS[rating].label}).`
  );

  return {
    type: 'COSMETIC',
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
    allergenNotices: Array.from(allergenNotices),
    explanation: `Scored ${totalScore}/100 (${RATING_BANDS[rating].label}) using AROGYA Cosmetic methodology (${ruleSetVersion}). Risk depends on actual concentration and exposure, which labels rarely disclose in full.`,
    dataSources: Array.from(dataSources),
    disclaimer: SCORE_DISCLAIMER,
    calculationSteps,
  };
}
