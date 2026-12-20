import { NutritionValues } from '../schemas/index.js';
import { normalizeToken } from '../ingredients/normalizer.js';

export interface AlternativeCandidate {
  id: string;
  type: 'FOOD' | 'COSMETIC';
  name: string;
  brandName?: string | null;
  category: string;
  subcategory?: string | null;
  totalScore: number | null;
  completeness: number;
  nutrition?: NutritionValues | null;
  highRiskAdditiveCount?: number;
}

export interface BetterAlternative {
  productId: string;
  scoreDelta: number;
  comparabilityNote: string;
  reasons: string[];
}

function categoriesAreComparable(base: AlternativeCandidate, other: AlternativeCandidate): boolean {
  if (base.type !== other.type) return false;
  if (base.id === other.id) return false;

  const baseSub = normalizeToken(base.subcategory ?? '');
  const otherSub = normalizeToken(other.subcategory ?? '');
  if (baseSub && otherSub) {
    return baseSub === otherSub;
  }

  const baseCat = normalizeToken(base.category);
  const otherCat = normalizeToken(other.category);
  return Boolean(baseCat && otherCat && baseCat === otherCat);
}

/**
 * Selects only genuinely comparable, sufficiently complete, higher-scoring alternatives,
 * with explicit, data-backed explanations (never fabricated claims).
 */
export function selectComparableAlternatives(
  base: AlternativeCandidate,
  pool: AlternativeCandidate[],
  options: { minCompleteness?: number; minScoreDelta?: number; maxResults?: number } = {}
): BetterAlternative[] {
  const minCompleteness = options.minCompleteness ?? 0.5;
  const minScoreDelta = options.minScoreDelta ?? 1;
  const maxResults = options.maxResults ?? 6;

  if (base.totalScore === null) return [];

  const results: BetterAlternative[] = [];

  for (const candidate of pool) {
    if (!categoriesAreComparable(base, candidate)) continue;
    if (candidate.totalScore === null) continue;
    if (candidate.completeness < minCompleteness) continue;

    const delta = Math.round((candidate.totalScore - base.totalScore) * 10) / 10;
    if (delta < minScoreDelta) continue;

    const reasons: string[] = [];

    if (base.type === 'FOOD' && base.nutrition && candidate.nutrition) {
      const compareLowerBetter = (
        label: string,
        baseVal: number | null | undefined,
        candVal: number | null | undefined
      ) => {
        if (baseVal != null && baseVal > 0 && candVal != null && candVal < baseVal) {
          const pct = Math.round(((baseVal - candVal) / baseVal) * 100);
          if (pct >= 10) {
            reasons.push(`${pct}% less ${label} per 100 g/ml`);
          }
        }
      };

      const compareHigherBetter = (
        label: string,
        baseVal: number | null | undefined,
        candVal: number | null | undefined
      ) => {
        if (baseVal != null && candVal != null && candVal > baseVal) {
          const diff = Math.round((candVal - baseVal) * 10) / 10;
          if (diff >= 1) {
            reasons.push(`+${diff} g more ${label} per 100 g/ml`);
          }
        }
      };

      compareLowerBetter('sugar', base.nutrition.sugars, candidate.nutrition.sugars);
      compareLowerBetter('saturated fat', base.nutrition.saturatedFat, candidate.nutrition.saturatedFat);
      compareLowerBetter('salt', base.nutrition.salt, candidate.nutrition.salt);
      compareHigherBetter('fibre', base.nutrition.fibre, candidate.nutrition.fibre);
      compareHigherBetter('protein', base.nutrition.protein, candidate.nutrition.protein);

      if (
        (base.highRiskAdditiveCount ?? 0) > 0 &&
        (candidate.highRiskAdditiveCount ?? 0) < (base.highRiskAdditiveCount ?? 0)
      ) {
        const diff = (base.highRiskAdditiveCount ?? 0) - (candidate.highRiskAdditiveCount ?? 0);
        reasons.push(`${diff} fewer high-risk additive${diff === 1 ? '' : 's'}`);
      }
    }

    if (reasons.length === 0) {
      reasons.push(`Higher overall score (+${delta} points) in ${candidate.category}`);
    }

    results.push({
      productId: candidate.id,
      scoreDelta: delta,
      comparabilityNote: candidate.subcategory
        ? `Same subcategory: ${candidate.subcategory}`
        : `Same category: ${candidate.category}`,
      reasons: reasons.slice(0, 3),
    });
  }

  return results.sort((a, b) => b.scoreDelta - a.scoreDelta).slice(0, maxResults);
}
