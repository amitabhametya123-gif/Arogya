import { NutritionProvenanceMap, NutritionValues } from '../schemas/index.js';
import { RatingCategory } from '../constants/index.js';

export type FoodCategoryVariant = 'GENERAL' | 'BEVERAGE' | 'FATS_OILS_NUTS' | 'CHEESE';
export type CosmeticForm = 'LEAVE_ON' | 'RINSE_OFF' | 'LIP' | 'EYE' | 'BABY' | 'UNKNOWN';
export type RiskLevel = 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' | 'UNKNOWN';
export type EvidenceGrade = 'STRONG' | 'LIMITED' | 'CONFLICTING' | 'NONE';

export interface ScoreFactor {
  id: string;
  label: string;
  detail: string;
  impact: number; // positive or negative contribution
  source?: string;
  evidenceGrade?: EvidenceGrade;
  tag?: string;
}

export interface SubScoreDetail {
  key: string;
  label: string;
  rawScore: number | null; // 0..100 when available
  configuredWeight: number; // 0..1
  effectiveWeight: number; // 0..1 after redistribution
  weightedContribution: number | null;
  available: boolean;
  basis: string;
  details?: Record<string, unknown>;
}

export interface OverrideApplied {
  code: string;
  reason: string;
  cappedRating: RatingCategory;
  source?: string;
}

export interface ScoreCalculationResult {
  type: 'FOOD' | 'COSMETIC';
  ruleSetVersion: string;
  totalScore: number | null; // null if below minimum completeness
  rating: RatingCategory;
  ratingLabel: string;
  completeness: number; // 0..1
  subScores: SubScoreDetail[];
  positives: ScoreFactor[];
  concerns: ScoreFactor[];
  missingInfo: string[];
  overrides: OverrideApplied[];
  allergenNotices: string[];
  explanation: string;
  dataSources: string[];
  disclaimer: string;
  calculationSteps: string[];
}

export interface FoodRuleSetConfig {
  weights: {
    nutrition: number; // default 0.60
    additives: number; // default 0.30
    organic: number; // default 0.10
  };
  minCompleteness: number; // default 0.50
  additivePenalties: {
    LOW: number;
    MODERATE: number;
    HIGH: number;
    maxLowTotalPenalty: number;
    maxModerateTotalPenalty: number;
  };
  overrides: {
    highRiskAdditiveCap: RatingCategory | null;
  };
  ratingThresholds: {
    excellent: number;
    good: number;
    poor: number;
  };
}

export interface CosmeticRuleSetConfig {
  weights: {
    hazardEvidence: number; // default 0.50
    regulatoryStatus: number; // default 0.30
    exposureContext: number; // default 0.20
  };
  minCompleteness: number; // default 0.50
  hazardPenalties: {
    LOW: number;
    MODERATE: number;
    HIGH: number;
  };
  exposureMultipliers: Record<CosmeticForm, number>;
  evidenceMultipliers: Record<EvidenceGrade, number>;
  regulatoryPenalties: {
    RESTRICTED: number;
    BANNED: number;
  };
  positionWeighting: {
    topThirdMultiplier: number;
    middleThirdMultiplier: number;
    bottomThirdMultiplier: number;
  };
  overrides: {
    bannedIngredientCap: RatingCategory | null;
  };
  ratingThresholds: {
    excellent: number;
    good: number;
    poor: number;
  };
}

export interface FoodAdditiveInput {
  code: string;
  name: string;
  riskLevel: RiskLevel;
  functionClass?: string | null;
  evidenceGrade?: EvidenceGrade;
  source?: string | null;
}

export interface FoodScoringInput {
  categoryVariant: FoodCategoryVariant;
  isPlainWater?: boolean;
  nutrition?: NutritionValues | null;
  nutritionProvenance?: NutritionProvenanceMap;
  includeEstimates?: boolean;
  additives?: FoodAdditiveInput[] | null; // null = ingredient list unavailable
  organicCertified?: boolean | null; // null = unverified / unknown
  allergens?: string[];
  dataSources?: string[];
}

export interface CosmeticIngredientScoringInput {
  name: string;
  position: number;
  hazardClass: RiskLevel | 'DEBATED';
  irritationPotential?: 'NONE' | 'LOW' | 'MODERATE' | 'HIGH';
  allergenFlag?: boolean;
  isFragranceAllergen?: boolean;
  regulatoryStatus?: 'PERMITTED' | 'RESTRICTED' | 'BANNED' | 'UNKNOWN';
  regulatoryNote?: string | null;
  evidenceGrade: EvidenceGrade;
  source?: string | null;
  contestedNote?: string | null;
}

export interface CosmeticScoringInput {
  form: CosmeticForm;
  ingredients: CosmeticIngredientScoringInput[] | null; // null = unknown
  dataSources?: string[];
}
