import { z } from 'zod';
import { PROVENANCE_VALUES, SUPPORTED_LOCALES } from '../constants/index.js';

// ---- Common enums ----
export const RoleSchema = z.enum(['USER', 'ADMIN']);
export const ProductTypeSchema = z.enum(['FOOD', 'COSMETIC']);
export const ScanKindSchema = z.enum(['PRODUCT', 'INGREDIENTS']);
export const ScanStatusSchema = z.enum([
  'UPLOADED',
  'PROCESSING',
  'NEEDS_REVIEW',
  'COMPLETE',
  'FAILED',
]);
export const ProductSourceSchema = z.enum(['OFF', 'OBF', 'USER', 'ADMIN']);
export const VerificationStatusSchema = z.enum([
  'UNVERIFIED',
  'PENDING',
  'VERIFIED',
  'REJECTED',
]);
export const NutritionBasisSchema = z.enum(['PER_100G', 'PER_100ML', 'PER_SERVING']);
export const ProvenanceSchema = z.enum(PROVENANCE_VALUES);
export const RiskLevelSchema = z.enum(['NONE', 'LOW', 'MODERATE', 'HIGH', 'UNKNOWN']);
export const EvidenceGradeSchema = z.enum(['STRONG', 'LIMITED', 'CONFLICTING', 'NONE']);
export const IngredientKindSchema = z.enum(['FOOD_INGREDIENT', 'ADDITIVE', 'COSMETIC']);
export const RuleSetStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']);
export const CosmeticFormSchema = z.enum([
  'LEAVE_ON',
  'RINSE_OFF',
  'LIP',
  'EYE',
  'BABY',
  'UNKNOWN',
]);
export const FoodCategoryVariantSchema = z.enum([
  'GENERAL',
  'BEVERAGE',
  'FATS_OILS_NUTS',
  'CHEESE',
]);
export const LocaleSchema = z.enum(SUPPORTED_LOCALES);

// ---- Error & Pagination Envelopes ----
export const ApiErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export function createPaginatedSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
  });
}

// ---- Auth & User ----
export const DietaryPreferencesSchema = z.object({
  allergens: z.array(z.string().trim().min(1).max(60)).default([]),
  vegetarian: z.boolean().default(false),
  vegan: z.boolean().default(false),
  diabeticFriendly: z.boolean().default(false),
  glutenFree: z.boolean().default(false),
  dairyFree: z.boolean().default(false),
  nutFree: z.boolean().default(false),
  units: z.enum(['metric', 'imperial']).default('metric'),
  theme: z.enum(['light', 'system']).default('light'),
});
export type DietaryPreferences = z.infer<typeof DietaryPreferencesSchema>;

export const RegisterRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include a letter')
    .regex(/[0-9]/, 'Password must include a number'),
  name: z.string().trim().min(1).max(100),
  locale: LocaleSchema.optional().default('en'),
});

export const LoginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
});

export const ForgotPasswordRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
});

export const ResetPasswordRequestSchema = z.object({
  token: z.string().min(16).max(256),
  password: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include a letter')
    .regex(/[0-9]/, 'Password must include a number'),
});

export const UpdateProfileRequestSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  locale: LocaleSchema.optional(),
  retainImages: z.boolean().optional(),
  dietaryPrefs: DietaryPreferencesSchema.partial().optional(),
});

// ---- Nutrition ----
export const NutritionValuesSchema = z.object({
  energyKcal: z.number().nonnegative().nullable().optional(),
  energyKj: z.number().nonnegative().nullable().optional(),
  fat: z.number().nonnegative().nullable().optional(),
  saturatedFat: z.number().nonnegative().nullable().optional(),
  carbs: z.number().nonnegative().nullable().optional(),
  sugars: z.number().nonnegative().nullable().optional(),
  addedSugars: z.number().nonnegative().nullable().optional(),
  protein: z.number().nonnegative().nullable().optional(),
  fibre: z.number().nonnegative().nullable().optional(),
  salt: z.number().nonnegative().nullable().optional(),
  sodium: z.number().nonnegative().nullable().optional(),
  servingSizeG: z.number().positive().nullable().optional(),
  fruitVegLegumePct: z.number().min(0).max(100).nullable().optional(),
  hasNonNutritiveSweeteners: z.boolean().nullable().optional(),
  vitaminsMinerals: z.record(z.string(), z.number().nonnegative()).optional(),
});
export type NutritionValues = z.infer<typeof NutritionValuesSchema>;

export const NutritionProvenanceMapSchema = z.record(z.string(), ProvenanceSchema);
export type NutritionProvenanceMap = z.infer<typeof NutritionProvenanceMapSchema>;

// ---- OCR & Vision Structured Outputs ----
export const OcrBlockSchema = z.object({
  text: z.string(),
  confidence: z.number().min(0).max(1),
  bbox: z
    .object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
    })
    .optional(),
});

export const OcrOutputSchema = z.object({
  provider: z.string(),
  modelVersion: z.string().optional(),
  language: z.string().nullable(),
  rawText: z.string(),
  blocks: z.array(OcrBlockSchema),
});
export type OcrOutput = z.infer<typeof OcrOutputSchema>;

export const PackagingFieldSchema = <T extends z.ZodTypeAny>(schema: T) =>
  z.object({
    value: schema.nullable(),
    confidence: z.number().min(0).max(1),
  });

export const PackagingObservationSchema = z.object({
  brand: PackagingFieldSchema(z.string()),
  productName: PackagingFieldSchema(z.string()),
  variant: PackagingFieldSchema(z.string()),
  packSize: PackagingFieldSchema(z.string()),
  category: PackagingFieldSchema(z.string()),
  productType: PackagingFieldSchema(ProductTypeSchema),
  claims: z.array(z.string()).default([]),
  dominantColors: z.array(z.string()).default([]),
  multipleProductsDetected: z.boolean().default(false),
  language: z.string().nullable().default(null),
  provider: z.string().optional(),
  modelVersion: z.string().optional(),
});
export type PackagingObservation = z.infer<typeof PackagingObservationSchema>;

export const AiIngredientInsightSchema = z.object({
  name: z.string(),
  role: z.string().nullable().default(null),
  summary: z.string(),
  kind: z.enum(['EVERYDAY_FOOD', 'ADDITIVE', 'COSMETIC', 'SPICE', 'OIL_FAT', 'SWEETENER']).default('EVERYDAY_FOOD'),
  isVegetarian: z.boolean().nullable().default(null),
});
export type AiIngredientInsight = z.infer<typeof AiIngredientInsightSchema>;

export const StructuredLabelSchema = z.object({
  brandName: z.string().nullable().default(null),
  productName: z.string().nullable().default(null),
  category: z.string().nullable().default(null),
  packSize: z.string().nullable().default(null),
  usageVerdict: z.string().nullable().default(null),
  productType: ProductTypeSchema.nullable().default(null),
  language: z.string().nullable().default(null),
  ingredients: z.array(z.string()).default([]),
  additives: z.array(z.string()).default([]),
  allergens: z.array(z.string()).default([]),
  mayContain: z.array(z.string()).default([]),
  claims: z.array(z.string()).default([]),
  ingredientInsights: z.array(AiIngredientInsightSchema).default([]),
  nutrition: NutritionValuesSchema.default({}),
  nutritionBasis: NutritionBasisSchema.nullable().default(null),
  confidence: z.number().min(0).max(1).default(0),
  provider: z.string().optional(),
  modelVersion: z.string().optional(),
});
export type StructuredLabel = z.infer<typeof StructuredLabelSchema>;

// ---- Scan API Schemas ----
export const UpdateScanTextSchema = z.object({
  editedText: z.string().max(25000),
  productType: ProductTypeSchema.optional(),
  cosmeticForm: CosmeticFormSchema.optional(),
  foodCategoryVariant: FoodCategoryVariantSchema.optional(),
  nutrition: NutritionValuesSchema.optional(),
  nutritionBasis: NutritionBasisSchema.optional(),
  organicClaimConfirmed: z.boolean().optional(),
});

export const ConfirmScanSchema = z.object({
  productId: z.string().uuid().optional(),
  rejectedCandidateIds: z.array(z.string().uuid()).optional(),
  editedText: z.string().max(25000).optional(),
  productType: ProductTypeSchema.optional(),
  cosmeticForm: CosmeticFormSchema.optional(),
  foodCategoryVariant: FoodCategoryVariantSchema.optional(),
  nutrition: NutritionValuesSchema.optional(),
  nutritionBasis: NutritionBasisSchema.optional(),
  includeEstimates: z.boolean().optional().default(false),
  organicClaimConfirmed: z.boolean().optional().default(false),
  barcode: z.string().trim().max(64).optional(),
  productName: z.string().trim().max(200).optional(),
  brandName: z.string().trim().max(150).optional(),
  category: z.string().trim().max(120).optional(),
});

// ---- Products & Submissions ----
export const ProductSearchQuerySchema = PaginationQuerySchema.extend({
  q: z.string().trim().max(120).optional().default(''),
  type: ProductTypeSchema.optional(),
  category: z.string().trim().max(100).optional(),
  includeExternal: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
});

export const CompareProductsSchema = z.object({
  productIds: z.array(z.string().uuid()).min(2).max(4),
});

export const ProductSubmissionRequestSchema = z.object({
  type: ProductTypeSchema,
  name: z.string().trim().min(2).max(200),
  brandName: z.string().trim().max(150).optional(),
  category: z.string().trim().min(2).max(120),
  quantity: z.string().trim().max(80).optional(),
  barcode: z.string().trim().max(64).optional(),
  ingredientsText: z.string().trim().max(10000).optional(),
  nutrition: NutritionValuesSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
  imageKeys: z
    .array(
      z
        .string()
        .max(500)
        .refine(
          (k) => !k.includes('..') && !k.startsWith('/') && !k.includes('\\') && !/[\x00-\x1f]/.test(k),
          'Invalid image key'
        )
    )
    .max(5)
    .optional()
    .default([]),
});

export const FavoriteRequestSchema = z.object({
  productId: z.string().uuid(),
});

// ---- Admin Schemas ----
export const AdminCreateReferenceSchema = z.object({
  title: z.string().trim().min(3).max(300),
  organization: z.string().trim().min(2).max(120),
  url: z
    .string()
    .url()
    .max(500)
    .refine((u) => /^https?:\/\//i.test(u), 'Reference URL must use http or https'),
  year: z.number().int().min(1900).max(2100),
  summary: z.string().trim().min(5).max(2000),
  evidenceType: z.string().trim().min(2).max(100),
});

export const AdminUpdateVerificationSchema = z.object({
  productId: z.string().uuid(),
  status: VerificationStatusSchema,
  note: z.string().max(500).optional(),
});

const RatingCategoryEnum = z.enum(['EXCELLENT', 'GOOD', 'POOR', 'BAD', 'INSUFFICIENT_DATA']);
const RatingThresholdsSchema = z.object({
  excellent: z.number().finite().min(0).max(100),
  good: z.number().finite().min(0).max(100),
  poor: z.number().finite().min(0).max(100),
});

export const FoodRuleSetConfigSchema = z.object({
  weights: z.object({
    nutrition: z.number().finite().min(0).max(1),
    additives: z.number().finite().min(0).max(1),
    organic: z.number().finite().min(0).max(1),
  }),
  minCompleteness: z.number().finite().min(0).max(1),
  additivePenalties: z.object({
    LOW: z.number().finite().min(0).max(100),
    MODERATE: z.number().finite().min(0).max(100),
    HIGH: z.number().finite().min(0).max(100),
    maxLowTotalPenalty: z.number().finite().min(0).max(100),
    maxModerateTotalPenalty: z.number().finite().min(0).max(100),
  }),
  overrides: z.object({
    highRiskAdditiveCap: RatingCategoryEnum.nullable(),
  }),
  ratingThresholds: RatingThresholdsSchema,
});

export const CosmeticRuleSetConfigSchema = z.object({
  weights: z.object({
    hazardEvidence: z.number().finite().min(0).max(1),
    regulatoryStatus: z.number().finite().min(0).max(1),
    exposureContext: z.number().finite().min(0).max(1),
  }),
  minCompleteness: z.number().finite().min(0).max(1),
  hazardPenalties: z.object({
    LOW: z.number().finite().min(0).max(100),
    MODERATE: z.number().finite().min(0).max(100),
    HIGH: z.number().finite().min(0).max(100),
  }),
  exposureMultipliers: z.object({
    LEAVE_ON: z.number().finite().min(0).max(5),
    RINSE_OFF: z.number().finite().min(0).max(5),
    LIP: z.number().finite().min(0).max(5),
    EYE: z.number().finite().min(0).max(5),
    BABY: z.number().finite().min(0).max(5),
    UNKNOWN: z.number().finite().min(0).max(5),
  }),
  evidenceMultipliers: z.object({
    STRONG: z.number().finite().min(0).max(2),
    LIMITED: z.number().finite().min(0).max(2),
    CONFLICTING: z.number().finite().min(0).max(2),
    NONE: z.number().finite().min(0).max(2),
  }),
  regulatoryPenalties: z.object({
    RESTRICTED: z.number().finite().min(0).max(100),
    BANNED: z.number().finite().min(0).max(100),
  }),
  positionWeighting: z.object({
    topThirdMultiplier: z.number().finite().min(0).max(5),
    middleThirdMultiplier: z.number().finite().min(0).max(5),
    bottomThirdMultiplier: z.number().finite().min(0).max(5),
  }),
  overrides: z.object({
    bannedIngredientCap: RatingCategoryEnum.nullable(),
  }),
  ratingThresholds: RatingThresholdsSchema,
});

export const RuleSetConfigSchema = z.union([FoodRuleSetConfigSchema, CosmeticRuleSetConfigSchema]);

export const AdminCreateRuleSetSchema = z.object({
  type: ProductTypeSchema,
  version: z.string().trim().min(1).max(40),
  changelog: z.string().trim().min(3).max(1000),
  config: RuleSetConfigSchema,
});

export const AdminUpdateRuleSetSchema = z.object({
  changelog: z.string().trim().min(3).max(1000).optional(),
  config: RuleSetConfigSchema.optional(),
});

export const AdminReviewDecisionSchema = z.object({
  note: z.string().max(500).optional(),
});

export const AdminAiReviewPatchSchema = z.object({
  candidateId: z.string().uuid(),
  note: z.string().max(500).optional(),
  markReviewed: z.boolean().default(true),
});

export const AdminCreateIngredientSchema = z.object({
  canonicalName: z.string().trim().min(1).max(200),
  inciName: z.string().trim().max(200).nullable().optional(),
  aliases: z.array(z.string().trim().min(1).max(200)).default([]),
  kind: IngredientKindSchema,
  eNumber: z.string().trim().max(32).nullable().optional(),
  insNumber: z.string().trim().max(32).nullable().optional(),
  functions: z.array(z.string().trim().max(80)).default([]),
  allergenTags: z.array(z.string().trim().max(60)).default([]),
  description: z.string().max(2000).nullable().optional(),
  isVegan: z.boolean().nullable().optional(),
  isVegetarian: z.boolean().nullable().optional(),
});

export const AdminUpdateUserSchema = z.object({
  role: RoleSchema.optional(),
  name: z.string().trim().min(1).max(100).optional(),
});
