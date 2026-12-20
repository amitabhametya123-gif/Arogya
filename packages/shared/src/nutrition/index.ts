import { NutritionProvenanceMap, NutritionValues } from '../schemas/index.js';
import { Provenance, REFERENCE_INTAKES } from '../constants/index.js';

export const KCAL_TO_KJ = 4.184;
export const SODIUM_TO_SALT = 2.5;

export function kcalToKj(kcal: number): number {
  return Math.round(kcal * KCAL_TO_KJ * 10) / 10;
}

export function kjToKcal(kj: number): number {
  return Math.round((kj / KCAL_TO_KJ) * 10) / 10;
}

export function sodiumToSalt(sodiumGrams: number): number {
  return Math.round(sodiumGrams * SODIUM_TO_SALT * 1000) / 1000;
}

export function saltToSodium(saltGrams: number): number {
  return Math.round((saltGrams / SODIUM_TO_SALT) * 1000) / 1000;
}

export function mgToGrams(mg: number): number {
  return Math.round((mg / 1000) * 10000) / 10000;
}

/**
 * Reconciles linked unit pairs (salt ↔ sodium, energyKcal ↔ energyKj) WITHOUT inventing missing data.
 * Only derives the mathematical equivalent when one member of the pair is actually present.
 */
export function normalizeNutritionUnits(
  values: NutritionValues,
  provenance: NutritionProvenanceMap = {},
  defaultProvenance: Provenance = 'database'
): { values: NutritionValues; provenance: NutritionProvenanceMap } {
  const next: NutritionValues = { ...values };
  const nextProv: NutritionProvenanceMap = { ...provenance };

  const setProv = (field: string, fallback: Provenance) => {
    if (!nextProv[field]) nextProv[field] = fallback;
  };

  if (next.energyKcal != null && next.energyKj == null) {
    next.energyKj = kcalToKj(next.energyKcal);
    setProv('energyKcal', defaultProvenance);
    nextProv.energyKj = nextProv.energyKcal;
  } else if (next.energyKj != null && next.energyKcal == null) {
    next.energyKcal = kjToKcal(next.energyKj);
    setProv('energyKj', defaultProvenance);
    nextProv.energyKcal = nextProv.energyKj;
  }

  if (next.salt != null && next.sodium == null) {
    next.sodium = saltToSodium(next.salt);
    setProv('salt', defaultProvenance);
    nextProv.sodium = nextProv.salt;
  } else if (next.sodium != null && next.salt == null) {
    next.salt = sodiumToSalt(next.sodium);
    setProv('sodium', defaultProvenance);
    nextProv.salt = nextProv.sodium;
  }

  for (const key of Object.keys(next)) {
    const val = (next as Record<string, unknown>)[key];
    if (val !== null && val !== undefined && key !== 'vitaminsMinerals') {
      setProv(key, defaultProvenance);
    }
  }

  return { values: next, provenance: nextProv };
}

/**
 * Strips fields marked as 'estimate' unless the user explicitly opts in.
 */
export function filterNutritionForScoring(
  values: NutritionValues,
  provenance: NutritionProvenanceMap,
  includeEstimates: boolean
): { values: NutritionValues; excludedFields: string[] } {
  if (includeEstimates) {
    return { values: { ...values }, excludedFields: [] };
  }
  const filtered: NutritionValues = { ...values };
  const excludedFields: string[] = [];

  for (const [key, prov] of Object.entries(provenance)) {
    if (prov === 'estimate' && key in filtered) {
      const current = (filtered as Record<string, unknown>)[key];
      if (current !== null && current !== undefined) {
        (filtered as Record<string, unknown>)[key] = null;
        excludedFields.push(key);
      }
    }
  }
  return { values: filtered, excludedFields };
}

/**
 * Returns percentage of daily reference intake (adult 2000 kcal guidance).
 */
export function percentOfReferenceIntake(
  field: keyof typeof REFERENCE_INTAKES,
  value: number | null | undefined
): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  const ref = REFERENCE_INTAKES[field];
  if (!ref || ref <= 0) return null;
  return Math.round((value / ref) * 100);
}

/**
 * Converts per-100g/100ml nutrition to per-serving values if servingSizeG is known.
 */
export function scaleNutritionPerServing(
  per100: NutritionValues,
  servingSizeG: number | null | undefined
): NutritionValues | null {
  if (!servingSizeG || servingSizeG <= 0) return null;
  const factor = servingSizeG / 100;
  const round = (v: number | null | undefined) =>
    v == null ? null : Math.round(v * factor * 100) / 100;

  return {
    energyKcal: round(per100.energyKcal),
    energyKj: round(per100.energyKj),
    fat: round(per100.fat),
    saturatedFat: round(per100.saturatedFat),
    carbs: round(per100.carbs),
    sugars: round(per100.sugars),
    addedSugars: round(per100.addedSugars),
    protein: round(per100.protein),
    fibre: round(per100.fibre),
    salt: round(per100.salt),
    sodium: round(per100.sodium),
    servingSizeG,
    fruitVegLegumePct: per100.fruitVegLegumePct ?? null,
    hasNonNutritiveSweeteners: per100.hasNonNutritiveSweeteners ?? null,
    vitaminsMinerals: per100.vitaminsMinerals
      ? Object.fromEntries(
          Object.entries(per100.vitaminsMinerals).map(([k, v]) => [k, Math.round(v * factor * 100) / 100])
        )
      : undefined,
  };
}
