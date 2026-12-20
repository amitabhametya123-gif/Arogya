import { COMMON_ALLERGENS } from '../constants/index.js';
import { ParsedIngredientItem } from './parser.js';

export interface KnowledgeIngredientRecord {
  id: string;
  canonicalName: string;
  inciName?: string | null;
  aliases: string[];
  kind: 'FOOD_INGREDIENT' | 'ADDITIVE' | 'COSMETIC';
  eNumber?: string | null;
  insNumber?: string | null;
  functions: string[];
  allergenTags: string[];
  description?: string | null;
  isVegan?: boolean | null;
  isVegetarian?: boolean | null;
}

export interface NormalizedIngredientMatch {
  position: number;
  rawText: string;
  normalizedQuery: string;
  percentage: number | null;
  status: 'MATCHED' | 'UNRECOGNIZED';
  matchMethod: 'EXACT_NAME' | 'E_NUMBER' | 'INS_NUMBER' | 'INCI_NAME' | 'ALIAS' | 'FUZZY' | 'NONE';
  matchConfidence: number;
  matchedRecord: KnowledgeIngredientRecord | null;
  detectedAllergens: string[];
  subIngredients: NormalizedIngredientMatch[];
}

export function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s/-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeAdditiveCode(code: string): string {
  return code
    .toLowerCase()
    .replace(/\bins\b/g, 'e')
    .replace(/[\s\-–]+/g, '');
}

/**
 * Simple character bigram Dice similarity (0..1) for deterministic fuzzy matching without I/O.
 */
export function diceSimilarity(a: string, b: string): number {
  const s1 = normalizeToken(a);
  const s2 = normalizeToken(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;

  const bigrams1 = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    bigrams1.set(bg, (bigrams1.get(bg) ?? 0) + 1);
  }
  let intersections = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = bigrams1.get(bg) ?? 0;
    if (count > 0) {
      intersections++;
      bigrams1.set(bg, count - 1);
    }
  }
  return (2 * intersections) / (s1.length - 1 + s2.length - 1);
}

function detectAllergensInText(text: string): string[] {
  const norm = normalizeToken(text);
  const hits = new Set<string>();
  for (const allergen of COMMON_ALLERGENS) {
    if (new RegExp(`\\b${allergen}\\b`, 'i').test(norm)) {
      hits.add(allergen);
    }
  }
  return Array.from(hits);
}

/**
 * Matches parsed ingredients against the real knowledge base records.
 * Unmatched items are ALWAYS retained and flagged UNRECOGNIZED — never dropped or guessed.
 */
export function normalizeIngredients(
  items: ParsedIngredientItem[],
  kb: KnowledgeIngredientRecord[],
  fuzzyThreshold = 0.84
): NormalizedIngredientMatch[] {
  const byName = new Map<string, KnowledgeIngredientRecord>();
  const byInci = new Map<string, KnowledgeIngredientRecord>();
  const byAlias = new Map<string, KnowledgeIngredientRecord>();
  const byENum = new Map<string, KnowledgeIngredientRecord>();
  const byIns = new Map<string, KnowledgeIngredientRecord>();

  for (const rec of kb) {
    byName.set(normalizeToken(rec.canonicalName), rec);
    if (rec.inciName) byInci.set(normalizeToken(rec.inciName), rec);
    for (const alias of rec.aliases) {
      byAlias.set(normalizeToken(alias), rec);
    }
    if (rec.eNumber) byENum.set(normalizeAdditiveCode(rec.eNumber), rec);
    if (rec.insNumber) byIns.set(normalizeAdditiveCode(rec.insNumber), rec);
  }

  const matchOne = (item: ParsedIngredientItem): NormalizedIngredientMatch => {
    const q = normalizeToken(item.name);
    let record: KnowledgeIngredientRecord | null = null;
    let method: NormalizedIngredientMatch['matchMethod'] = 'NONE';
    let confidence = 0;

    // 1. E-number match (leaf items only — never mislabel a compound ingredient like "Seasoning (... E330)" as the additive itself)
    const isCompound = item.subIngredients.length > 0;
    if (!isCompound) {
      for (const e of item.eNumbers) {
        const hit = byENum.get(normalizeAdditiveCode(e));
        if (hit) {
          record = hit;
          method = 'E_NUMBER';
          confidence = 1;
          break;
        }
      }

      // 2. INS-number match (Indian FSSAI labels)
      if (!record) {
        for (const ins of item.insNumbers) {
          const hit = byIns.get(normalizeAdditiveCode(ins)) ?? byENum.get(normalizeAdditiveCode(ins));
          if (hit) {
            record = hit;
            method = 'INS_NUMBER';
            confidence = 0.98;
            break;
          }
        }
      }
    }

    // 3. Exact canonical name
    if (!record && q && byName.has(q)) {
      record = byName.get(q)!;
      method = 'EXACT_NAME';
      confidence = 1;
    }

    // 4. Exact INCI name (cosmetics)
    if (!record && q && byInci.has(q)) {
      record = byInci.get(q)!;
      method = 'INCI_NAME';
      confidence = 0.99;
    }

    // 5. Exact alias
    if (!record && q && byAlias.has(q)) {
      record = byAlias.get(q)!;
      method = 'ALIAS';
      confidence = 0.95;
    }

    // 6. Fuzzy match above threshold
    if (!record && q.length >= 4) {
      let bestScore = 0;
      let bestRec: KnowledgeIngredientRecord | null = null;
      for (const rec of kb) {
        const candidates = [rec.canonicalName, rec.inciName ?? '', ...rec.aliases].filter(Boolean);
        for (const c of candidates) {
          const score = diceSimilarity(q, c);
          if (score > bestScore) {
            bestScore = score;
            bestRec = rec;
          }
        }
      }
      if (bestRec && bestScore >= fuzzyThreshold) {
        record = bestRec;
        method = 'FUZZY';
        confidence = Math.round(bestScore * 100) / 100;
      }
    }

    const allergenSet = new Set<string>(detectAllergensInText(item.rawText));
    if (record) {
      for (const a of record.allergenTags) allergenSet.add(a.toLowerCase());
    }

    return {
      position: item.position,
      rawText: item.rawText,
      normalizedQuery: q,
      percentage: item.percentage,
      status: record ? 'MATCHED' : 'UNRECOGNIZED',
      matchMethod: method,
      matchConfidence: confidence,
      matchedRecord: record,
      detectedAllergens: Array.from(allergenSet),
      subIngredients: item.subIngredients.map(matchOne),
    };
  };

  return items.map(matchOne);
}
