import { describe, expect, it } from 'vitest';
import {
  KnowledgeIngredientRecord,
  normalizeIngredients,
} from '../ingredients/normalizer.js';
import { parseIngredientList } from '../ingredients/parser.js';
import { detectProductType, detectScriptLanguage, segmentOcrText } from '../ingredients/segmenter.js';

const MINI_KB: KnowledgeIngredientRecord[] = [
  {
    id: '1',
    canonicalName: 'Sugar',
    aliases: ['cane sugar', 'sucrose'],
    kind: 'FOOD_INGREDIENT',
    functions: ['sweetener'],
    allergenTags: [],
    isVegan: true,
    isVegetarian: true,
  },
  {
    id: '2',
    canonicalName: 'Citric acid',
    aliases: ['acidity regulator'],
    kind: 'ADDITIVE',
    eNumber: 'E330',
    insNumber: 'INS 330',
    functions: ['acidity regulator'],
    allergenTags: [],
  },
  {
    id: '3',
    canonicalName: 'Glycerin',
    inciName: 'Glycerin',
    aliases: ['glycerol'],
    kind: 'COSMETIC',
    functions: ['humectant'],
    allergenTags: [],
  },
];

describe('Ingredient parser', () => {
  it('preserves order, nested parentheses, percentages, and allergen statements', () => {
    const raw =
      'Ingredients: Whole wheat flour (52%), chocolate (sugar, cocoa mass (35%), cocoa butter), INS 330. Contains: wheat, milk. May contain traces of peanuts, tree nuts.';
    const parsed = parseIngredientList(raw);

    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[0]?.name).toMatch(/whole wheat flour/i);
    expect(parsed.items[0]?.percentage).toBe(52);
    expect(parsed.items[1]?.subIngredients).toHaveLength(3);
    expect(parsed.items[1]?.subIngredients[1]?.percentage).toBe(35);
    expect(parsed.items[2]?.insNumbers).toContain('INS 330');
    expect(parsed.contains).toEqual(['wheat', 'milk']);
    expect(parsed.mayContain).toEqual(['peanuts', 'tree nuts']);
  });

  it('repairs unbalanced parentheses and extracts multi-code bare Indian INS additives', () => {
    const raw =
      'Cereal Products(61%)(Rice Meal(42%),Corn Meal(19%),Edible vegetable oil(palmolein,sesame oil),*Seasoning(spices,iodised salt,acidity regulators(330,296,334),emulsifier(414),flavour enhancers(627&631)),Gram meal(3%) *as flavouring agent . ~contains onion and garlic';
    const parsed = parseIngredientList(raw);
    expect(parsed.items.length).toBeGreaterThanOrEqual(5);
    const seasoning = parsed.items.find((i) => /seasoning/i.test(i.rawText));
    expect(seasoning).toBeDefined();
    expect(seasoning?.insNumbers).toEqual(
      expect.arrayContaining(['INS 330', 'INS 296', 'INS 334', 'INS 414', 'INS 627', 'INS 631'])
    );
  });
});

describe('Ingredient normalizer', () => {
  it('matches INS numbers and keeps unmatched ingredients as UNRECOGNIZED', () => {
    const parsed = parseIngredientList('Sugar, INS 330, Mystery Regional Spice');
    const normalized = normalizeIngredients(parsed.items, MINI_KB);

    expect(normalized[0]?.status).toBe('MATCHED');
    expect(normalized[1]?.status).toBe('MATCHED');
    expect(normalized[1]?.matchMethod).toBe('INS_NUMBER');
    expect(normalized[2]?.status).toBe('UNRECOGNIZED');
    expect(normalized[2]?.rawText).toBe('Mystery Regional Spice');
  });

  it('matches cosmetic INCI names', () => {
    const parsed = parseIngredientList('Glycerin');
    const normalized = normalizeIngredients(parsed.items, MINI_KB);
    expect(normalized[0]?.status).toBe('MATCHED');
    expect(normalized[0]?.matchedRecord?.canonicalName).toBe('Glycerin');
  });
});

describe('OCR text segmenter', () => {
  it('detects English, Hindi (Devanagari), and Bengali scripts', () => {
    expect(detectScriptLanguage('Wheat flour, sugar')).toBe('en');
    expect(detectScriptLanguage('गेहूं का आटा, चीनी')).toBe('hi');
    expect(detectScriptLanguage('গমের আটা, চিনি')).toBe('bn');
    expect(detectScriptLanguage('Ingredients: चीनी')).toBe('mixed');
  });

  it('auto-detects food vs cosmetic from real label markers', () => {
    expect(detectProductType('Aqua, Glycerin, Phenoxyethanol, Niacinamide').type).toBe('COSMETIC');
    expect(detectProductType('Wheat flour, Sugar, Palm oil, Milk solids').type).toBe('FOOD');
  });

  it('extracts only explicitly printed nutrition numbers and leaves missing fields undefined', () => {
    const segmented = segmentOcrText(
      'Ingredients: Wheat flour, sugar.\nNutrition Info per 100g\nEnergy: 420 kcal\nSugars: 18.5 g\nSodium: 320 mg'
    );
    expect(segmented.detectedNutritionBasis).toBe('PER_100G');
    expect(segmented.detectedNutrition.energyKcal).toBe(420);
    expect(segmented.detectedNutrition.sugars).toBe(18.5);
    expect(segmented.detectedNutrition.sodium).toBeCloseTo(0.32, 3);
    expect(segmented.detectedNutrition.protein).toBeUndefined();
    expect(segmented.detectedNutrition.fibre).toBeUndefined();
  });
});
