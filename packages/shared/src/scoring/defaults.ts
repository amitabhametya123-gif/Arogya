import { CosmeticRuleSetConfig, FoodRuleSetConfig } from './types.js';

export const DEFAULT_FOOD_RULE_SET_VERSION = 'food-v1.0.0';
export const DEFAULT_COSMETIC_RULE_SET_VERSION = 'cosmetic-v1.0.0';

export const DEFAULT_FOOD_RULE_CONFIG: FoodRuleSetConfig = {
  weights: {
    nutrition: 0.6,
    additives: 0.3,
    organic: 0.1,
  },
  minCompleteness: 0.5,
  additivePenalties: {
    LOW: 5,
    MODERATE: 18,
    HIGH: 45,
    maxLowTotalPenalty: 20, // Cap so low-risk additives never dominate
    maxModerateTotalPenalty: 54,
  },
  overrides: {
    highRiskAdditiveCap: 'POOR',
  },
  ratingThresholds: {
    excellent: 75,
    good: 50,
    poor: 25,
  },
};

export const DEFAULT_COSMETIC_RULE_CONFIG: CosmeticRuleSetConfig = {
  weights: {
    hazardEvidence: 0.5,
    regulatoryStatus: 0.3,
    exposureContext: 0.2,
  },
  minCompleteness: 0.5,
  hazardPenalties: {
    LOW: 4,
    MODERATE: 14,
    HIGH: 32,
  },
  exposureMultipliers: {
    RINSE_OFF: 0.65,
    LEAVE_ON: 1.0,
    LIP: 1.15,
    EYE: 1.15,
    BABY: 1.25,
    UNKNOWN: 1.0,
  },
  evidenceMultipliers: {
    STRONG: 1.0,
    LIMITED: 0.65,
    CONFLICTING: 0.45,
    NONE: 0.0,
  },
  regulatoryPenalties: {
    RESTRICTED: 15,
    BANNED: 60,
  },
  positionWeighting: {
    topThirdMultiplier: 1.15,
    middleThirdMultiplier: 0.9,
    bottomThirdMultiplier: 0.65,
  },
  overrides: {
    bannedIngredientCap: 'BAD',
  },
  ratingThresholds: {
    excellent: 75,
    good: 50,
    poor: 25,
  },
};
