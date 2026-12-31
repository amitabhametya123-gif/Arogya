import { describe, expect, it } from 'vitest';
import { buildSearchQueries, rankProductCandidates } from '../matching/index.js';
import { selectComparableAlternatives } from '../recommendations/index.js';

describe('Product matching & ranking', () => {
  it('builds normalized search queries handling OCR confusions', () => {
    const queries = buildSearchQueries({
      brand: { value: 'Amul', confidence: 0.9 },
      productName: { value: 'G0ld Milk', confidence: 0.85 },
      variant: { value: 'Full Cream', confidence: 0.8 },
      packSize: { value: '500 ml', confidence: 0.8 },
      category: { value: 'Dairy', confidence: 0.9 },
      productType: { value: 'FOOD', confidence: 0.95 },
      claims: [],
      dominantColors: [],
      multipleProductsDetected: false,
      language: 'en',
    });
    expect(queries.some((q) => q.includes('gold milk'))).toBe(true);
    expect(queries.length).toBeGreaterThanOrEqual(2);
  });

  it('returns LIKELY_MATCH only when top candidate clears confidence and lead gap', () => {
    const res = rankProductCandidates(
      {
        brand: { value: 'TestBrand', confidence: 0.9 },
        productName: { value: 'Rolled Oats', confidence: 0.95 },
        variant: { value: null, confidence: 0 },
        packSize: { value: '500 g', confidence: 0.9 },
        category: { value: 'Cereals', confidence: 0.9 },
        productType: { value: 'FOOD', confidence: 0.95 },
        claims: [],
        dominantColors: [],
        multipleProductsDetected: false,
        language: 'en',
      },
      [
        {
          id: 'p1',
          name: 'Rolled Oats',
          brandName: 'TestBrand',
          category: 'Cereals',
          quantity: '500 g',
          type: 'FOOD',
          dataCompleteness: 1,
        },
        {
          id: 'p2',
          name: 'Corn Flakes',
          brandName: 'OtherCo',
          category: 'Cereals',
          quantity: '300 g',
          type: 'FOOD',
          dataCompleteness: 1,
        },
      ]
    );
    expect(res.decision).toBe('LIKELY_MATCH');
    expect(res.candidates[0]?.productId).toBe('p1');
    expect(res.candidates[0]?.evidence.matchedPackSize).toBe('500 g');
  });

  it('returns NO_MATCH when no candidate passes minimum threshold', () => {
    const res = rankProductCandidates(
      {
        brand: { value: 'Regional Sweet Shop', confidence: 0.9 },
        productName: { value: 'Kesar Peda', confidence: 0.9 },
        variant: { value: null, confidence: 0 },
        packSize: { value: '250 g', confidence: 0.8 },
        category: { value: 'Sweets', confidence: 0.8 },
        productType: { value: 'FOOD', confidence: 0.9 },
        claims: [],
        dominantColors: [],
        multipleProductsDetected: false,
        language: 'en',
      },
      [
        {
          id: 'p1',
          name: 'Shampoo',
          brandName: 'SalonPro',
          category: 'Hair Care',
          quantity: '200 ml',
          type: 'COSMETIC',
          dataCompleteness: 1,
        },
      ]
    );
    expect(res.decision).toBe('NO_MATCH');
    expect(res.candidates).toHaveLength(0);
  });
});

describe('Comparable alternatives selector', () => {
  it('excludes different categories, low completeness, and non-better scores', () => {
    const alts = selectComparableAlternatives(
      {
        id: 'base',
        type: 'FOOD',
        name: 'Sweet Cereal',
        category: 'Breakfast Cereals',
        totalScore: 45,
        completeness: 1,
        nutrition: { sugars: 25, saturatedFat: 3, salt: 1.0, fibre: 2, protein: 6 },
      },
      [
        {
          id: 'good-alt',
          type: 'FOOD',
          name: 'Plain Oats',
          category: 'Breakfast Cereals',
          totalScore: 86,
          completeness: 1,
          nutrition: { sugars: 1, saturatedFat: 1, salt: 0.02, fibre: 10, protein: 12 },
        },
        {
          id: 'wrong-cat',
          type: 'FOOD',
          name: 'Mineral Water',
          category: 'Beverages',
          totalScore: 100,
          completeness: 1,
        },
        {
          id: 'incomplete',
          type: 'FOOD',
          name: 'Unknown Cereal',
          category: 'Breakfast Cereals',
          totalScore: 90,
          completeness: 0.2,
        },
      ]
    );
    expect(alts).toHaveLength(1);
    expect(alts[0]?.productId).toBe('good-alt');
    expect(alts[0]?.reasons.some((r) => r.includes('less sugar'))).toBe(true);
  });

  it('matches comparable food families even under broad root categories', () => {
    const alts = selectComparableAlternatives(
      {
        id: 'n1',
        type: 'FOOD',
        name: '2-minutes masala noodles',
        category: 'plant based foods and beverages',
        subcategory: 'plant based foods',
        totalScore: 33,
        completeness: 1,
        nutrition: { sugars: 3, saturatedFat: 9, salt: 2.5, fibre: 2, protein: 8 },
      },
      [
        {
          id: 'n2',
          type: 'FOOD',
          name: 'Whole Wheat Noodles',
          category: 'Instant noodles',
          totalScore: 76,
          completeness: 1,
          nutrition: { sugars: 1, saturatedFat: 1, salt: 0.5, fibre: 7, protein: 12 },
        },
        {
          id: 'j1',
          type: 'FOOD',
          name: 'Mineral Water',
          category: 'plant based foods and beverages',
          subcategory: 'plant based foods',
          totalScore: 100,
          completeness: 1,
        },
      ]
    );
    expect(alts).toHaveLength(1);
    expect(alts[0]?.productId).toBe('n2');
  });
});
