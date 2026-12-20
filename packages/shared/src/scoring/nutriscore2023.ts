import { NutritionValues } from '../schemas/index.js';
import { FoodCategoryVariant } from './types.js';
import { kcalToKj, sodiumToSalt } from '../nutrition/index.js';

export interface NutriScore2023Result {
  variant: FoodCategoryVariant;
  rawPoints: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'E';
  negativePoints: number;
  positivePoints: number;
  breakdown: Record<string, number>;
  subScore0To100: number;
  fieldsUsed: string[];
  fieldsMissing: string[];
}

function thresholdPoints(value: number, thresholds: readonly number[]): number {
  let pts = 0;
  for (const t of thresholds) {
    if (value > t) pts++;
    else break;
  }
  return pts;
}

// Updated Nutri-Score 2023 published point tables (per 100g / 100ml)
const GENERAL_ENERGY_KJ = [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350]; // 0..10
const GENERAL_SAT_FAT = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; // 0..10
const GENERAL_SUGARS = [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51]; // 0..15
const GENERAL_SALT = [
  0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4, 1.6, 1.8, 2.0,
  2.2, 2.4, 2.6, 2.8, 3.0, 3.2, 3.4, 3.6, 3.8, 4.0,
]; // 0..20
const GENERAL_FIBER = [3.0, 4.1, 5.2, 6.3, 7.4]; // 0..5
const GENERAL_PROTEIN = [2.4, 4.8, 7.2, 9.6, 12, 14, 17]; // 0..7

const FATS_ENERGY_FROM_SAT_KJ = [120, 240, 360, 480, 600, 720, 840, 960, 1080, 1200]; // 0..10
const FATS_SAT_TOTAL_RATIO = [10, 16, 22, 28, 34, 40, 46, 52, 58, 64]; // 0..10

const BEV_ENERGY_KJ = [30, 90, 150, 210, 240, 270, 300, 330, 360, 390]; // 0..10
const BEV_SUGARS = [0.5, 2, 3.5, 5, 6, 7, 8, 9, 10, 11]; // 0..10
const BEV_FIBER = [3.0, 4.1, 5.2, 6.3, 7.4]; // 0..5
const BEV_PROTEIN = [1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0]; // 0..7

function fvlPointsGeneral(pct: number): number {
  if (pct > 80) return 5;
  if (pct > 60) return 2;
  if (pct > 40) return 1;
  return 0;
}

function fvlPointsBeverage(pct: number): number {
  if (pct > 80) return 6;
  if (pct > 60) return 4;
  if (pct > 40) return 2;
  return 0;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function mapLinear(val: number, best: number, worst: number): number {
  const ratio = (worst - val) / (worst - best);
  return Math.round(clamp(ratio * 100, 0, 100));
}

/**
 * Pure implementation of the updated 2023 Nutri-Score nutrient-profiling algorithm.
 * Returns null if the core negative nutrients (energy, sugars, saturated fat, salt) are missing.
 */
export function computeNutriScore2023(
  nutrition: NutritionValues,
  variant: FoodCategoryVariant,
  options: { isPlainWater?: boolean } = {}
): NutriScore2023Result | null {
  if (variant === 'BEVERAGE' && options.isPlainWater) {
    return {
      variant,
      rawPoints: -15,
      grade: 'A',
      negativePoints: 0,
      positivePoints: 0,
      breakdown: { water: 0 },
      subScore0To100: 100,
      fieldsUsed: ['isPlainWater'],
      fieldsMissing: [],
    };
  }

  const energyKj =
    nutrition.energyKj ?? (nutrition.energyKcal != null ? kcalToKj(nutrition.energyKcal) : null);
  const satFat = nutrition.saturatedFat ?? null;
  const sugars = nutrition.sugars ?? null;
  const salt = nutrition.salt ?? (nutrition.sodium != null ? sodiumToSalt(nutrition.sodium) : null);

  const fieldsUsed: string[] = [];
  const fieldsMissing: string[] = [];

  if (energyKj != null) fieldsUsed.push('energy');
  else fieldsMissing.push('energy');
  if (satFat != null) fieldsUsed.push('saturatedFat');
  else fieldsMissing.push('saturatedFat');
  if (sugars != null) fieldsUsed.push('sugars');
  else fieldsMissing.push('sugars');
  if (salt != null) fieldsUsed.push('salt');
  else fieldsMissing.push('salt');

  // Do NOT impute missing core nutrition fields
  if (energyKj == null || satFat == null || sugars == null || salt == null) {
    return null;
  }

  const fibre = nutrition.fibre ?? null;
  const protein = nutrition.protein ?? null;
  const fvlPct = nutrition.fruitVegLegumePct ?? null;

  if (fibre != null) fieldsUsed.push('fibre');
  else fieldsMissing.push('fibre');
  if (protein != null) fieldsUsed.push('protein');
  else fieldsMissing.push('protein');
  if (fvlPct != null) fieldsUsed.push('fruitVegLegumePct');

  if (variant === 'BEVERAGE') {
    const energyPts = thresholdPoints(energyKj, BEV_ENERGY_KJ);
    const satFatPts = thresholdPoints(satFat, GENERAL_SAT_FAT);
    const sugarPts = thresholdPoints(sugars, BEV_SUGARS);
    const saltPts = thresholdPoints(salt, GENERAL_SALT);
    const nnsPts = nutrition.hasNonNutritiveSweeteners ? 4 : 0;

    const fiberPts = fibre != null ? thresholdPoints(fibre, BEV_FIBER) : 0;
    const proteinPts = protein != null ? thresholdPoints(protein, BEV_PROTEIN) : 0;
    const fvlPts = fvlPct != null ? fvlPointsBeverage(fvlPct) : 0;

    const negativePoints = energyPts + satFatPts + sugarPts + saltPts + nnsPts;
    const positivePoints = fiberPts + proteinPts + fvlPts;
    const rawPoints = negativePoints - positivePoints;

    let grade: NutriScore2023Result['grade'] = 'E';
    if (rawPoints <= 2) grade = 'B';
    else if (rawPoints <= 6) grade = 'C';
    else if (rawPoints <= 9) grade = 'D';

    return {
      variant,
      rawPoints,
      grade,
      negativePoints,
      positivePoints,
      breakdown: {
        energyPts,
        satFatPts,
        sugarPts,
        saltPts,
        nnsPts,
        fiberPts: fiberPts === 0 ? 0 : -fiberPts,
        proteinPts: proteinPts === 0 ? 0 : -proteinPts,
        fvlPts: fvlPts === 0 ? 0 : -fvlPts,
      },
      subScore0To100: mapLinear(rawPoints, -2, 16),
      fieldsUsed,
      fieldsMissing,
    };
  }

  if (variant === 'FATS_OILS_NUTS') {
    const energyFromSatKj = satFat * 37; // 37 kJ per g fat
    const energyPts = thresholdPoints(energyFromSatKj, FATS_ENERGY_FROM_SAT_KJ);
    const ratio =
      nutrition.fat != null && nutrition.fat > 0 ? (satFat / nutrition.fat) * 100 : 0;
    const satRatioPts = thresholdPoints(ratio, FATS_SAT_TOTAL_RATIO);
    const sugarPts = thresholdPoints(sugars, GENERAL_SUGARS);
    const saltPts = thresholdPoints(salt, GENERAL_SALT);

    const fiberPts = fibre != null ? thresholdPoints(fibre, GENERAL_FIBER) : 0;
    const proteinPts = protein != null ? thresholdPoints(protein, GENERAL_PROTEIN) : 0;
    const fvlPts = fvlPct != null ? fvlPointsGeneral(fvlPct) : 0;

    const negativePoints = energyPts + satRatioPts + sugarPts + saltPts;
    const countedProtein = negativePoints < 7 ? proteinPts : 0;
    const positivePoints = fiberPts + countedProtein + fvlPts;
    const rawPoints = negativePoints - positivePoints;

    let grade: NutriScore2023Result['grade'] = 'E';
    if (rawPoints <= -6) grade = 'A';
    else if (rawPoints <= 2) grade = 'B';
    else if (rawPoints <= 10) grade = 'C';
    else if (rawPoints <= 18) grade = 'D';

    return {
      variant,
      rawPoints,
      grade,
      negativePoints,
      positivePoints,
      breakdown: {
        energyFromSatPts: energyPts,
        satTotalRatioPts: satRatioPts,
        sugarPts,
        saltPts,
        fiberPts: fiberPts === 0 ? 0 : -fiberPts,
        proteinPts: countedProtein === 0 ? 0 : -countedProtein,
        fvlPts: fvlPts === 0 ? 0 : -fvlPts,
      },
      subScore0To100: mapLinear(rawPoints, -10, 26),
      fieldsUsed,
      fieldsMissing,
    };
  }

  // GENERAL or CHEESE
  const energyPts = thresholdPoints(energyKj, GENERAL_ENERGY_KJ);
  const satFatPts = thresholdPoints(satFat, GENERAL_SAT_FAT);
  const sugarPts = thresholdPoints(sugars, GENERAL_SUGARS);
  const saltPts = thresholdPoints(salt, GENERAL_SALT);

  const fiberPts = fibre != null ? thresholdPoints(fibre, GENERAL_FIBER) : 0;
  const proteinPts = protein != null ? thresholdPoints(protein, GENERAL_PROTEIN) : 0;
  const fvlPts = fvlPct != null ? fvlPointsGeneral(fvlPct) : 0;

  const negativePoints = energyPts + satFatPts + sugarPts + saltPts;

  // Protein cap exception: cheese is exempt; general foods exclude protein when N >= 11
  const allowProtein = variant === 'CHEESE' || negativePoints < 11;
  const countedProtein = allowProtein ? proteinPts : 0;
  const positivePoints = fiberPts + countedProtein + fvlPts;
  const rawPoints = negativePoints - positivePoints;

  let grade: NutriScore2023Result['grade'] = 'E';
  if (rawPoints <= -1) grade = 'A';
  else if (rawPoints <= 2) grade = 'B';
  else if (rawPoints <= 10) grade = 'C';
  else if (rawPoints <= 18) grade = 'D';

  return {
    variant,
    rawPoints,
    grade,
    negativePoints,
    positivePoints,
    breakdown: {
      energyPts,
      satFatPts,
      sugarPts,
      saltPts,
      fiberPts: fiberPts === 0 ? 0 : -fiberPts,
      proteinPts: countedProtein === 0 ? 0 : -countedProtein,
      fvlPts: fvlPts === 0 ? 0 : -fvlPts,
    },
    subScore0To100: mapLinear(rawPoints, -10, 28),
    fieldsUsed,
    fieldsMissing,
  };
}
