import { PackagingObservation } from '../schemas/index.js';
import { diceSimilarity, normalizeToken } from '../ingredients/normalizer.js';

export interface CandidateProductInput {
  id: string;
  name: string;
  brandName?: string | null;
  category?: string | null;
  quantity?: string | null;
  type: 'FOOD' | 'COSMETIC';
  dataCompleteness: number;
}

export interface RankedCandidateResult {
  productId: string;
  confidence: number;
  rank: number;
  evidence: {
    brandSimilarity: number;
    nameSimilarity: number;
    sizeMatch: number;
    categorySimilarity: number;
    matchedBrandText: string | null;
    matchedNameText: string | null;
    matchedPackSize: string | null;
  };
}

export interface RankingThresholds {
  highConfidence: number;
  clearLeadGap: number;
  minimumCandidate: number;
  maxResults: number;
}

export const DEFAULT_RANKING_THRESHOLDS: RankingThresholds = {
  highConfidence: 0.78,
  clearLeadGap: 0.12,
  minimumCandidate: 0.35,
  maxResults: 5,
};

/**
 * Normalizes common OCR confusions (0/O, 1/l/I) for fuzzy query generation only.
 */
export function normalizeForMatching(text: string): string {
  return normalizeToken(text)
    .replace(/\b0/g, 'o')
    .replace(/([a-z])0([a-z])/g, '$1o$2')
    .replace(/([a-z])1([a-z])/g, '$1l$2');
}

function normalizePackSize(size: string | null | undefined): string {
  if (!size) return '';
  return size.toLowerCase().replace(/\s+/g, '').replace(/gms?$/, 'g').replace(/ltr?s?$/, 'l');
}

/**
 * Builds multiple search queries from a packaging observation (brand+name, name only, brand+category+size).
 */
export function buildSearchQueries(obs: PackagingObservation): string[] {
  const queries = new Set<string>();
  const brand = obs.brand.value?.trim() ?? '';
  const name = obs.productName.value?.trim() ?? '';
  const variant = obs.variant.value?.trim() ?? '';
  const category = obs.category.value?.trim() ?? '';
  const size = obs.packSize.value?.trim() ?? '';

  if (brand && name) queries.add(`${brand} ${name}`.trim());
  if (brand && name && variant) queries.add(`${brand} ${name} ${variant}`.trim());
  if (name) queries.add(name);
  if (brand && category && size) queries.add(`${brand} ${category} ${size}`.trim());
  if (brand && category) queries.add(`${brand} ${category}`.trim());

  // Also include OCR-confusion-normalized variants
  for (const q of Array.from(queries)) {
    const cleaned = normalizeForMatching(q);
    if (cleaned && cleaned !== q.toLowerCase()) queries.add(cleaned);
  }

  return Array.from(queries).filter((q) => q.length >= 2);
}

/**
 * Transparently ranks candidate products using brand, name, pack size, and category similarity.
 * Never returns fabricated products; operates strictly on provided DB/OFF/OBF candidates.
 */
export function rankProductCandidates(
  obs: PackagingObservation,
  candidates: CandidateProductInput[],
  thresholds: RankingThresholds = DEFAULT_RANKING_THRESHOLDS
): {
  decision: 'LIKELY_MATCH' | 'MULTIPLE_MATCHES' | 'NO_MATCH';
  candidates: RankedCandidateResult[];
} {
  const obsBrand = obs.brand.value ? normalizeForMatching(obs.brand.value) : '';
  const obsName = obs.productName.value ? normalizeForMatching(obs.productName.value) : '';
  const obsVariant = obs.variant.value ? normalizeForMatching(obs.variant.value) : '';
  const obsFullName = [obsName, obsVariant].filter(Boolean).join(' ');
  const obsSize = normalizePackSize(obs.packSize.value);
  const obsCat = obs.category.value ? normalizeForMatching(obs.category.value) : '';

  const scored = candidates
    .map((c) => {
      const cBrand = normalizeForMatching(c.brandName ?? '');
      const cName = normalizeForMatching(c.name);
      const cCat = normalizeForMatching(c.category ?? '');
      const cSize = normalizePackSize(c.quantity);

      const brandSimilarity = obsBrand && cBrand ? diceSimilarity(obsBrand, cBrand) : 0;
      const nameSimBase = obsName ? diceSimilarity(obsName, cName) : 0;
      const nameSimFull = obsFullName ? diceSimilarity(obsFullName, cName) : 0;
      const nameSimilarity = Math.max(nameSimBase, nameSimFull);
      const categorySimilarity = obsCat && cCat ? diceSimilarity(obsCat, cCat) : 0;

      let sizeMatch = 0;
      if (obsSize && cSize) {
        sizeMatch = obsSize === cSize ? 1 : cSize.includes(obsSize) || obsSize.includes(cSize) ? 0.6 : 0;
      }

      // Dynamic weighting so absent observation fields don't unfairly crush a valid match
      let weightSum = 0;
      let weighted = 0;
      if (obsName) {
        weighted += nameSimilarity * 0.5;
        weightSum += 0.5;
      }
      if (obsBrand) {
        weighted += brandSimilarity * 0.25;
        weightSum += 0.25;
      }
      if (obsCat) {
        weighted += categorySimilarity * 0.15;
        weightSum += 0.15;
      }
      if (obsSize) {
        weighted += sizeMatch * 0.1;
        weightSum += 0.1;
      }

      const confidence =
        weightSum > 0 ? Math.round((weighted / weightSum) * 1000) / 1000 : 0;

      return {
        productId: c.id,
        confidence,
        rank: 0,
        evidence: {
          brandSimilarity: Math.round(brandSimilarity * 100) / 100,
          nameSimilarity: Math.round(nameSimilarity * 100) / 100,
          sizeMatch,
          categorySimilarity: Math.round(categorySimilarity * 100) / 100,
          matchedBrandText: brandSimilarity >= 0.6 ? c.brandName ?? null : null,
          matchedNameText: nameSimilarity >= 0.5 ? c.name : null,
          matchedPackSize: sizeMatch >= 0.6 ? c.quantity ?? null : null,
        },
      };
    })
    .filter((r) => r.confidence >= thresholds.minimumCandidate)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, thresholds.maxResults)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  if (scored.length === 0) {
    return { decision: 'NO_MATCH', candidates: [] };
  }

  const first = scored[0]!;
  const second = scored[1];
  const hasClearLead = !second || first.confidence - second.confidence >= thresholds.clearLeadGap;

  if (first.confidence >= thresholds.highConfidence && hasClearLead) {
    return { decision: 'LIKELY_MATCH', candidates: scored };
  }

  return { decision: 'MULTIPLE_MATCHES', candidates: scored };
}
