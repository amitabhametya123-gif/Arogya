import { NutritionValues } from '../schemas/index.js';
import { COMMON_ALLERGENS } from '../constants/index.js';
import { kjToKcal, mgToGrams } from '../nutrition/index.js';

export interface SegmentedOcrText {
  ingredientsText: string;
  allergensText: string;
  claims: string[];
  detectedNutrition: NutritionValues;
  detectedNutritionBasis: 'PER_100G' | 'PER_100ML' | 'PER_SERVING' | null;
  detectedLanguage: 'en' | 'hi' | 'bn' | 'mixed' | 'unknown';
  detectedProductType: 'FOOD' | 'COSMETIC' | null;
  detectedProductTypeReason: string | null;
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const BENGALI_RE = /[\u0980-\u09FF]/;
const LATIN_RE = /[A-Za-z]/;

const COSMETIC_MARKERS = [
  'aqua',
  'glycerin',
  'sodium laureth sulfate',
  'sodium lauryl sulfate',
  'dimethicone',
  'cetearyl alcohol',
  'phenoxyethanol',
  'niacinamide',
  'tocopheryl acetate',
  'parfum',
  'fragrance',
  'caprylic/capric triglyceride',
  'butylene glycol',
  'hyaluronic acid',
  'ci 77891',
  'linalool',
  'limonene',
  'methylparaben',
  'propylparaben',
  'salicylic acid',
  'retinol',
];

const FOOD_MARKERS = [
  'wheat flour',
  'sugar',
  'edible vegetable oil',
  'palm oil',
  'milk solids',
  'salt',
  'cocoa',
  'rice',
  'energy',
  'carbohydrate',
  'protein',
  'saturated fat',
  'dietary fibre',
  'dietary fiber',
  'sodium',
  'ins ',
];

const CLAIM_PATTERNS = [
  /\b(?:no added sugar|sugar free|low fat|high protein|high fibre|high fiber|whole grain|organic|vegan|vegetarian|gluten free|paraben free|sulfate free|sulphate free|dermatologically tested|non-comedogenic|cruelty free|fragrance free)\b/gi,
];

/**
 * Detects dominant script language among English, Hindi (Devanagari), Bengali, or mixed.
 */
export function detectScriptLanguage(text: string): 'en' | 'hi' | 'bn' | 'mixed' | 'unknown' {
  const hasDeva = DEVANAGARI_RE.test(text);
  const hasBen = BENGALI_RE.test(text);
  const hasLat = LATIN_RE.test(text);
  const count = [hasDeva, hasBen, hasLat].filter(Boolean).length;
  if (count === 0) return 'unknown';
  if (count > 1) return 'mixed';
  if (hasDeva) return 'hi';
  if (hasBen) return 'bn';
  return 'en';
}

/**
 * Infers food vs cosmetic purely from lexical markers present in the extracted text.
 * Returns null if ambiguous. User can always override.
 */
export function detectProductType(text: string): {
  type: 'FOOD' | 'COSMETIC' | null;
  reason: string | null;
} {
  const lower = text.toLowerCase();
  const cosmeticHits = COSMETIC_MARKERS.filter((m) => lower.includes(m));
  const foodHits = FOOD_MARKERS.filter((m) => lower.includes(m));

  if (cosmeticHits.length >= 2 && cosmeticHits.length > foodHits.length) {
    return {
      type: 'COSMETIC',
      reason: `Matched cosmetic INCI markers: ${cosmeticHits.slice(0, 3).join(', ')}`,
    };
  }
  if (foodHits.length >= 2 && foodHits.length > cosmeticHits.length) {
    return {
      type: 'FOOD',
      reason: `Matched food label markers: ${foodHits.slice(0, 3).join(', ')}`,
    };
  }
  return { type: null, reason: null };
}

function parseNumber(raw: string): number | null {
  const n = Number.parseFloat(raw.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Extracts ONLY explicitly printed nutrition numbers from OCR text. Never guesses or imputes.
 */
export function extractNutritionFromText(text: string): {
  nutrition: NutritionValues;
  basis: 'PER_100G' | 'PER_100ML' | 'PER_SERVING' | null;
} {
  const norm = text.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ');
  const nutrition: NutritionValues = {};

  let basis: 'PER_100G' | 'PER_100ML' | 'PER_SERVING' | null = null;
  if (/per\s*100\s*ml/i.test(norm)) basis = 'PER_100ML';
  else if (/per\s*100\s*g/i.test(norm)) basis = 'PER_100G';
  else if (/per\s*serv(?:e|ing)/i.test(norm)) basis = 'PER_SERVING';

  const kcalMatch = norm.match(/\benergy\b[^0-9]{0,20}(\d+(?:[.,]\d+)?)\s*kcal/i)
    ?? norm.match(/(\d+(?:[.,]\d+)?)\s*kcal/i);
  if (kcalMatch?.[1]) {
    nutrition.energyKcal = parseNumber(kcalMatch[1]);
  }

  const kjMatch = norm.match(/(\d+(?:[.,]\d+)?)\s*kj\b/i);
  if (kjMatch?.[1]) {
    const kj = parseNumber(kjMatch[1]);
    if (kj !== null) {
      nutrition.energyKj = kj;
      if (nutrition.energyKcal == null) nutrition.energyKcal = kjToKcal(kj);
    }
  }

  const captureGrams = (pattern: RegExp): number | null => {
    const m = norm.match(pattern);
    return m?.[1] ? parseNumber(m[1]) : null;
  };

  const totalFat = captureGrams(/(?:total\s+)?fat\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*g\b/i);
  if (totalFat !== null) nutrition.fat = totalFat;

  const satFat = captureGrams(/saturated\s+fat(?:ty\s+acids)?\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*g\b/i);
  if (satFat !== null) nutrition.saturatedFat = satFat;

  const carbs = captureGrams(/carbohydrates?\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*g\b/i);
  if (carbs !== null) nutrition.carbs = carbs;

  const addedSugars = captureGrams(/added\s+sugars?\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*g\b/i);
  if (addedSugars !== null) nutrition.addedSugars = addedSugars;

  const totalSugars = captureGrams(/(?<!added\s+)(?:total\s+)?sugars?\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*g\b/i);
  if (totalSugars !== null) nutrition.sugars = totalSugars;

  const protein = captureGrams(/proteins?\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*g\b/i);
  if (protein !== null) nutrition.protein = protein;

  const fibre = captureGrams(/(?:dietary\s+)?fib(?:re|er)\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*g\b/i);
  if (fibre !== null) nutrition.fibre = fibre;

  const saltG = captureGrams(/\bsalt\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*g\b/i);
  if (saltG !== null) nutrition.salt = saltG;

  const sodiumMgMatch = norm.match(/\bsodium\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*mg\b/i);
  if (sodiumMgMatch?.[1]) {
    const mg = parseNumber(sodiumMgMatch[1]);
    if (mg !== null) nutrition.sodium = mgToGrams(mg);
  } else {
    const sodiumG = captureGrams(/\bsodium\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*g\b/i);
    if (sodiumG !== null) nutrition.sodium = sodiumG;
  }

  return { nutrition, basis };
}

/**
 * Segments merged OCR text into ingredients, allergen notices, claims, and nutrition values.
 */
export function segmentOcrText(rawText: string): SegmentedOcrText {
  const detectedLanguage = detectScriptLanguage(rawText);
  const { type: detectedProductType, reason: detectedProductTypeReason } = detectProductType(rawText);

  // Extract ingredients section if labeled
  const ingMatch = rawText.match(
    /(?:ingredients?|composition|सामग्री|উপাদান)\s*[:\-–]?\s*([\s\S]*?)(?=\n\s*(?:nutrition(?:al)?\s*(?:info|information|facts|panel)|energy\b|best before|net\s*wt|manufactured|mktd|stored?|$)|$)/i
  );
  const ingredientsText = (ingMatch?.[1] ?? rawText).trim();

  // Allergen text extraction
  const allergenLines: string[] = [];
  const allergenMatch = rawText.match(
    /(?:allergen\s*(?:info|information|advice)|contains|may\s+contain)[^\n.]*/gi
  );
  if (allergenMatch) allergenLines.push(...allergenMatch.map((s) => s.trim()));

  // Check if common allergen words appear in rawText
  if (allergenLines.length === 0) {
    const lower = rawText.toLowerCase();
    const hits = COMMON_ALLERGENS.filter((a) => new RegExp(`\\b${a}\\b`, 'i').test(lower));
    if (hits.length > 0) {
      allergenLines.push(`Mentioned terms: ${Array.from(new Set(hits)).join(', ')}`);
    }
  }

  const claimsSet = new Set<string>();
  for (const re of CLAIM_PATTERNS) {
    for (const m of rawText.matchAll(re)) {
      if (m[0]) claimsSet.add(m[0].trim());
    }
  }

  const { nutrition: detectedNutrition, basis: detectedNutritionBasis } =
    extractNutritionFromText(rawText);

  return {
    ingredientsText,
    allergensText: allergenLines.join(' | '),
    claims: Array.from(claimsSet),
    detectedNutrition,
    detectedNutritionBasis,
    detectedLanguage,
    detectedProductType,
    detectedProductTypeReason,
  };
}
