export const AROGYA_NAME = 'AROGYA';
export const AROGYA_TAGLINE = 'Know What You Consume. Choose What Is Better.';

export const SCORE_DISCLAIMER =
  'This score is an informational estimate based on available data and is not medical advice or a diagnosis.';

export const NO_REFERENCE_TEXT = 'No reference on file';

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_IMAGES_PER_SCAN = 5;
export const MIN_IMAGE_DIMENSION_PX = 250;
export const MAX_IMAGE_EDGE_PX = 2048;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const PROVENANCE_VALUES = [
  'database',
  'label_ocr_confirmed',
  'user_entered',
  'estimate',
] as const;

export type Provenance = (typeof PROVENANCE_VALUES)[number];

export const RATING_BANDS = {
  EXCELLENT: { min: 75, max: 100, label: 'Excellent', color: '#1F5D3A', bg: '#EAF7F0' },
  GOOD: { min: 50, max: 74, label: 'Good', color: '#4DAA7A', bg: '#E6F5EC' },
  POOR: { min: 25, max: 49, label: 'Poor', color: '#9E7000', bg: '#FDF6DC' },
  BAD: { min: 0, max: 24, label: 'Bad', color: '#B82C2C', bg: '#FDECEC' },
  INSUFFICIENT_DATA: { min: -1, max: -1, label: 'Insufficient data', color: '#576065', bg: '#F1F0EA' },
} as const;

export type RatingCategory = keyof typeof RATING_BANDS;

export const COMMON_ALLERGENS = [
  'milk',
  'dairy',
  'lactose',
  'egg',
  'eggs',
  'peanut',
  'peanuts',
  'tree nut',
  'almond',
  'cashew',
  'walnut',
  'hazelnut',
  'pistachio',
  'soy',
  'soya',
  'soybean',
  'wheat',
  'gluten',
  'barley',
  'rye',
  'oats',
  'fish',
  'shellfish',
  'crustacean',
  'prawn',
  'shrimp',
  'sesame',
  'mustard',
  'celery',
  'lupin',
  'sulphite',
  'sulfite',
  'sulphites',
  'mollusc',
] as const;

// Reference daily intakes (adults, 2000 kcal / EU FIC & FSSAI general guidance)
export const REFERENCE_INTAKES = {
  energyKcal: 2000,
  energyKj: 8400,
  fat: 70, // g
  saturatedFat: 20, // g
  carbs: 260, // g
  sugars: 90, // g (total sugars reference)
  addedSugars: 50, // g (WHO free sugars <10% energy)
  protein: 50, // g
  fibre: 30, // g
  salt: 5, // g (WHO recommendation)
  sodium: 2, // g (WHO 2000 mg/day)
} as const;

export const SUPPORTED_LOCALES = ['en', 'hi', 'bn'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
