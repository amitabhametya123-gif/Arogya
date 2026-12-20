/**
 * AROGYA Reference Data Seed Script
 *
 * Strictly loads ONLY real, publicly documented reference data:
 *  - Scientific & regulatory references (EFSA, IARC, SCCS, CIR, WHO/JECFA, FSSAI)
 *  - Starter list of food additives (E-numbers / INS-numbers)
 *  - Starter list of cosmetic INCI ingredients
 *  - Active v1.0.0 AROGYA Food & Cosmetic ScoringRuleSets
 *  - Optional admin account ONLY if SEED_ADMIN_EMAIL & SEED_ADMIN_PASSWORD are set
 *
 * NEVER seeds invented/fabricated commercial products.
 */
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import argon2 from 'argon2';

const localEnv = path.resolve(process.cwd(), '.env');
const rootEnv = path.resolve(process.cwd(), '../../.env');
if (fs.existsSync(localEnv)) {
  dotenv.config({ path: localEnv });
} else if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
}
import { PrismaClient } from '@prisma/client';
import {
  DEFAULT_COSMETIC_RULE_CONFIG,
  DEFAULT_COSMETIC_RULE_SET_VERSION,
  DEFAULT_FOOD_RULE_CONFIG,
  DEFAULT_FOOD_RULE_SET_VERSION,
} from '@arogya/shared';

const prisma = new PrismaClient();

const REFERENCES = [
  {
    key: 'efsa-e171-2021',
    title: 'Safety assessment of titanium dioxide (E171) as a food additive',
    organization: 'EFSA',
    url: 'https://www.efsa.europa.eu/en/efsajournal/pub/6585',
    year: 2021,
    summary:
      'EFSA concluded that titanium dioxide (E171) can no longer be considered safe as a food additive due to genotoxicity concerns that could not be ruled out.',
    evidenceType: 'Regulatory re-evaluation',
  },
  {
    key: 'efsa-e211-2016',
    title: 'Re-evaluation of benzoic acid (E210), sodium benzoate (E211), potassium benzoate (E212) and calcium benzoate (E213)',
    organization: 'EFSA',
    url: 'https://www.efsa.europa.eu/en/efsajournal/pub/4433',
    year: 2016,
    summary:
      'EFSA set a group acceptable daily intake (ADI) of 5 mg/kg bw/day and noted high-consumption exposure scenarios in children could exceed the ADI.',
    evidenceType: 'Regulatory re-evaluation',
  },
  {
    key: 'efsa-e330-2024',
    title: 'EFSA Food Additives Database — Citric acid (E330)',
    organization: 'EFSA',
    url: 'https://www.efsa.europa.eu/en/topics/topic/food-additives',
    year: 2024,
    summary:
      'Citric acid is widely authorized quantum satis as an acidity regulator and antioxidant in foods and beverages.',
    evidenceType: 'Regulatory database',
  },
  {
    key: 'efsa-e322-2017',
    title: 'Re-evaluation of lecithins (E322) as a food additive',
    organization: 'EFSA',
    url: 'https://www.efsa.europa.eu/en/efsajournal/pub/4742',
    year: 2017,
    summary:
      'EFSA concluded there is no need for a numerical ADI and no safety concern for lecithins at reported uses; soy/egg allergen labeling applies.',
    evidenceType: 'Regulatory re-evaluation',
  },
  {
    key: 'iarc-aspartame-2023',
    title: 'IARC Monographs Vol 134 — Aspartame evaluation (Group 2B)',
    organization: 'IARC',
    url: 'https://www.iarc.who.int/featured-news/media-centre-iarc-news-aspartame-hazard-and-risk-assessment-results-released/',
    year: 2023,
    summary:
      'IARC classified aspartame as possibly carcinogenic to humans (Group 2B, limited evidence), while JECFA reaffirmed the ADI of 40 mg/kg bw/day.',
    evidenceType: 'Hazard classification',
  },
  {
    key: 'efsa-e250-2017',
    title: 'Re-evaluation of potassium nitrite (E249) and sodium nitrite (E250) as food additives',
    organization: 'EFSA',
    url: 'https://www.efsa.europa.eu/en/efsajournal/pub/4786',
    year: 2017,
    summary:
      'EFSA derived an ADI of 0.07 mg/kg bw/day for nitrite ion and highlighted nitrosamine formation potential in cured meats.',
    evidenceType: 'Regulatory re-evaluation',
  },
  {
    key: 'efsa-e129-2013',
    title: 'EFSA opinion on Allura Red AC (E129)',
    organization: 'EFSA',
    url: 'https://www.efsa.europa.eu/en/efsajournal/pub/1327',
    year: 2009,
    summary:
      'EU requires warning label for possible effects on activity and attention in children for foods containing E129.',
    evidenceType: 'Regulatory re-evaluation',
  },
  {
    key: 'sccs-phenoxyethanol-2016',
    title: 'SCCS Opinion on Phenoxyethanol (SCCS/1575/16)',
    organization: 'SCCS',
    url: 'https://health.ec.europa.eu/scientific-committees/scientific-committee-consumer-safety-sccs_en',
    year: 2016,
    summary:
      'Considered safe as a preservative in cosmetic products at a maximum concentration of 1.0%; concentration is not disclosed on ingredient labels alone.',
    evidenceType: 'Safety opinion',
  },
  {
    key: 'cir-sls-2015',
    title: 'CIR Safety Assessment of Sodium Lauryl Sulfate and Related Sulfates',
    organization: 'CIR',
    url: 'https://www.cir-safety.org/',
    year: 2015,
    summary:
      'Safe in formulations designed for discontinuous brief use followed by thorough rinsing; may cause irritation in prolonged leave-on exposure.',
    evidenceType: 'Safety assessment',
  },
  {
    key: 'eu-cosing-fragrance',
    title: 'EU CosIng — Regulated Fragrance Allergens (Annex III)',
    organization: 'EU CosIng',
    url: 'https://ec.europa.eu/growth/tools-databases/cosing/',
    year: 2023,
    summary:
      'Linalool and limonene must be individually declared on cosmetic labels above threshold concentrations (0.001% leave-on, 0.01% rinse-off).',
    evidenceType: 'Regulatory annex',
  },
  {
    key: 'eu-cosing-hydroquinone',
    title: 'EU Cosmetics Regulation Annex II — Hydroquinone',
    organization: 'EU CosIng',
    url: 'https://ec.europa.eu/growth/tools-databases/cosing/',
    year: 2023,
    summary:
      'Prohibited in general over-the-counter cosmetic products in the EU; regulated under restricted/prescription frameworks in multiple jurisdictions.',
    evidenceType: 'Regulatory annex',
  },
  {
    key: 'cir-niacinamide-2005',
    title: 'CIR Safety Assessment of Niacinamide',
    organization: 'CIR',
    url: 'https://www.cir-safety.org/',
    year: 2005,
    summary:
      'Niacinamide (vitamin B3) is considered safe as used in cosmetic formulations.',
    evidenceType: 'Safety assessment',
  },
  {
    key: 'cir-glycerin-2019',
    title: 'CIR Safety Assessment of Glycerin as Used in Cosmetics',
    organization: 'CIR',
    url: 'https://www.cir-safety.org/',
    year: 2019,
    summary:
      'Glycerin is widely used as a humectant and considered safe in cosmetic products under current use practices.',
    evidenceType: 'Safety assessment',
  },
];

async function main() {
  console.log('Seeding AROGYA reference data...');

  // 1. Seed default active scoring rule sets
  await prisma.scoringRuleSet.upsert({
    where: {
      type_version: { type: 'FOOD', version: DEFAULT_FOOD_RULE_SET_VERSION },
    },
    update: {},
    create: {
      type: 'FOOD',
      version: DEFAULT_FOOD_RULE_SET_VERSION,
      status: 'ACTIVE',
      changelog: 'Initial AROGYA food scoring methodology (2023 Nutri-Score 60%, Additives 30%, Verified Organic 10%).',
      config: DEFAULT_FOOD_RULE_CONFIG as object,
      publishedAt: new Date(),
    },
  });

  await prisma.scoringRuleSet.upsert({
    where: {
      type_version: { type: 'COSMETIC', version: DEFAULT_COSMETIC_RULE_SET_VERSION },
    },
    update: {},
    create: {
      type: 'COSMETIC',
      version: DEFAULT_COSMETIC_RULE_SET_VERSION,
      status: 'ACTIVE',
      changelog: 'Initial AROGYA cosmetic scoring methodology (Hazard 50%, Regulatory 30%, Exposure 20%).',
      config: DEFAULT_COSMETIC_RULE_CONFIG as object,
      publishedAt: new Date(),
    },
  });

  // 2. Seed Scientific References
  const refMap = new Map<string, string>();
  for (const ref of REFERENCES) {
    const existing = await prisma.scientificReference.findFirst({
      where: { title: ref.title, organization: ref.organization },
    });
    if (existing) {
      refMap.set(ref.key, existing.id);
    } else {
      const created = await prisma.scientificReference.create({
        data: {
          title: ref.title,
          organization: ref.organization,
          url: ref.url,
          year: ref.year,
          summary: ref.summary,
          evidenceType: ref.evidenceType,
        },
      });
      refMap.set(ref.key, created.id);
    }
  }

  // 3. Seed Food Additives (E / INS numbers)
  const additives = [
    {
      canonicalName: 'Citric acid',
      aliases: ['e330', 'ins 330', 'acidity regulator 330'],
      eNumber: 'E330',
      insNumber: 'INS 330',
      functionClass: 'Acidity regulator',
      riskLevel: 'NONE' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'Naturally occurring organic acid commonly used to adjust tartness and pH.',
      refKey: 'efsa-e330-2024',
      claim: 'Widely authorized quantum satis as an acidity regulator.',
      direction: 'NEUTRAL' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: [] as string[],
      regulatoryNotes: { EU: 'Authorized', India_FSSAI: 'Permitted GMP (INS 330)' },
    },
    {
      canonicalName: 'Lecithins',
      aliases: ['soy lecithin', 'soya lecithin', 'e322', 'ins 322', 'emulsifier 322'],
      eNumber: 'E322',
      insNumber: 'INS 322',
      functionClass: 'Emulsifier',
      riskLevel: 'NONE' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'Emulsifier typically derived from soy, sunflower, or egg yolk.',
      refKey: 'efsa-e322-2017',
      claim: 'No numerical ADI required; allergen declaration applies when soy or egg derived.',
      direction: 'NEUTRAL' as const,
      isVegan: null,
      isVegetarian: true,
      allergenTags: ['soy'],
      regulatoryNotes: { EU: 'Authorized', India_FSSAI: 'Permitted (INS 322)' },
    },
    {
      canonicalName: 'Sodium benzoate',
      aliases: ['e211', 'ins 211', 'preservative 211'],
      eNumber: 'E211',
      insNumber: 'INS 211',
      functionClass: 'Preservative',
      riskLevel: 'LOW' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'Preservative used in acidic beverages, sauces, and pickled foods.',
      refKey: 'efsa-e211-2016',
      claim: 'Group ADI of 5 mg/kg bw/day; high beverage consumption may approach ADI in children.',
      direction: 'CONCERN' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: [],
      regulatoryNotes: { EU: 'Restricted max levels', India_FSSAI: 'Permitted with max limits (INS 211)' },
    },
    {
      canonicalName: 'Allura Red AC',
      aliases: ['e129', 'ins 129', 'fd&c red 40', 'red 40'],
      eNumber: 'E129',
      insNumber: 'INS 129',
      functionClass: 'Colour',
      riskLevel: 'MODERATE' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'Synthetic azo food dye used for red colouring.',
      refKey: 'efsa-e129-2013',
      claim: 'EU requires child-activity warning label on foods containing E129.',
      direction: 'CONCERN' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: [],
      regulatoryNotes: { EU: 'Warning label required', India_FSSAI: 'Restricted max limits (INS 129)' },
    },
    {
      canonicalName: 'Aspartame',
      aliases: ['e951', 'ins 951', 'sweetener 951'],
      eNumber: 'E951',
      insNumber: 'INS 951',
      functionClass: 'Sweetener',
      riskLevel: 'MODERATE' as const,
      evidenceGrade: 'CONFLICTING' as const,
      description: 'Non-nutritive intense sweetener; contains a source of phenylalanine.',
      refKey: 'iarc-aspartame-2023',
      claim: 'IARC Group 2B (limited evidence); JECFA reaffirmed ADI 40 mg/kg bw/day.',
      direction: 'CONTESTED' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: [],
      regulatoryNotes: { EU: 'Authorized with PKU label', India_FSSAI: 'Permitted with label declaration' },
    },
    {
      canonicalName: 'Sodium nitrite',
      aliases: ['e250', 'ins 250'],
      eNumber: 'E250',
      insNumber: 'INS 250',
      functionClass: 'Preservative',
      riskLevel: 'MODERATE' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'Curing salt and preservative used in processed meats.',
      refKey: 'efsa-e250-2017',
      claim: 'ADI 0.07 mg/kg bw/day; potential nitrosamine formation noted.',
      direction: 'CONCERN' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: [],
      regulatoryNotes: { EU: 'Restricted', India_FSSAI: 'Restricted to specified meat products' },
    },
    {
      canonicalName: 'Titanium dioxide',
      aliases: ['e171', 'ins 171', 'ci 77891'],
      eNumber: 'E171',
      insNumber: 'INS 171',
      functionClass: 'Colour',
      riskLevel: 'HIGH' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'White pigment banned as a food additive in the EU since 2022.',
      refKey: 'efsa-e171-2021',
      claim: 'EFSA concluded E171 can no longer be considered safe as a food additive.',
      direction: 'CONCERN' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: [],
      regulatoryNotes: { EU: 'Banned in food (2022)', India_FSSAI: 'Check current FSSAI limits' },
    },
    {
      canonicalName: 'Sodium bicarbonate',
      aliases: ['baking soda', 'e500', 'e500ii', 'ins 500'],
      eNumber: 'E500',
      insNumber: 'INS 500',
      functionClass: 'Raising agent',
      riskLevel: 'NONE' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'Common leavening and acidity-regulating salt.',
      refKey: 'efsa-e330-2024',
      claim: 'Recognized safe under good manufacturing practice.',
      direction: 'NEUTRAL' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: [],
      regulatoryNotes: { EU: 'Authorized GMP', India_FSSAI: 'Permitted GMP (INS 500)' },
    },
    {
      canonicalName: 'Ascorbic acid',
      aliases: ['vitamin c', 'e300', 'ins 300'],
      eNumber: 'E300',
      insNumber: 'INS 300',
      functionClass: 'Antioxidant',
      riskLevel: 'NONE' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'Vitamin C used as an antioxidant and flour treatment agent.',
      refKey: 'efsa-e330-2024',
      claim: 'Authorized antioxidant with established nutrient role.',
      direction: 'POSITIVE' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: [],
      regulatoryNotes: { EU: 'Authorized GMP', India_FSSAI: 'Permitted GMP (INS 300)' },
    },
    {
      canonicalName: 'Sugar',
      aliases: ['sucrose', 'cane sugar', 'refined sugar'],
      eNumber: null,
      insNumber: null,
      functionClass: null,
      riskLevel: 'NONE' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'Sweetening carbohydrate; evaluate intake per 100 g via nutrition panel.',
      refKey: null,
      claim: '',
      direction: 'NEUTRAL' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: [],
      regulatoryNotes: {},
    },
    {
      canonicalName: 'Wheat flour',
      aliases: ['refined wheat flour', 'maida', 'atta', 'whole wheat flour'],
      eNumber: null,
      insNumber: null,
      functionClass: null,
      riskLevel: 'NONE' as const,
      evidenceGrade: 'STRONG' as const,
      description: 'Cereal flour containing gluten.',
      refKey: null,
      claim: '',
      direction: 'NEUTRAL' as const,
      isVegan: true,
      isVegetarian: true,
      allergenTags: ['wheat', 'gluten'],
      regulatoryNotes: {},
    },
  ];

  for (const item of additives) {
    const kind = item.eNumber ? 'ADDITIVE' : 'FOOD_INGREDIENT';
    const ing = await prisma.ingredient.upsert({
      where: { canonicalName: item.canonicalName },
      update: { aliases: item.aliases, allergenTags: item.allergenTags },
      create: {
        canonicalName: item.canonicalName,
        aliases: item.aliases,
        kind,
        eNumber: item.eNumber,
        insNumber: item.insNumber,
        functions: item.functionClass ? [item.functionClass] : [],
        allergenTags: item.allergenTags,
        description: item.description,
        isVegan: item.isVegan,
        isVegetarian: item.isVegetarian,
      },
    });

    if (item.eNumber) {
      await prisma.additive.upsert({
        where: { ingredientId: ing.id },
        update: { riskLevel: item.riskLevel, regulatoryNotes: item.regulatoryNotes },
        create: {
          ingredientId: ing.id,
          eNumber: item.eNumber,
          insNumber: item.insNumber,
          functionClass: item.functionClass,
          riskLevel: item.riskLevel,
          regulatoryNotes: item.regulatoryNotes,
          evidenceGrade: item.evidenceGrade,
        },
      });
    }

    if (item.refKey && refMap.has(item.refKey)) {
      await prisma.ingredientReference.upsert({
        where: {
          ingredientId_referenceId: {
            ingredientId: ing.id,
            referenceId: refMap.get(item.refKey)!,
          },
        },
        update: {},
        create: {
          ingredientId: ing.id,
          referenceId: refMap.get(item.refKey)!,
          claim: item.claim,
          direction: item.direction,
        },
      });
    }
  }

  // 3b. Seed common everyday Indian food ingredients (plain-language descriptions; zero fake brand products)
  const commonFoods: Array<{
    canonicalName: string;
    aliases: string[];
    functions: string[];
    description: string;
    isVegan: boolean | null;
    isVegetarian: boolean | null;
    allergenTags?: string[];
  }> = [
    { canonicalName: 'Potato', aliases: ['potatoes', 'aloo'], functions: ['Base ingredient'], description: 'Everyday root vegetable with carbs, potassium, and vitamin C. Frying adds extra calories and fat.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Edible vegetable oil', aliases: ['vegetable oil', 'refined vegetable oil'], functions: ['Cooking oil'], description: 'Blend of plant oils used for frying or texture. Health impact depends on the oil type inside (e.g., palmolein vs sunflower or rice bran).', isVegan: true, isVegetarian: true },
    { canonicalName: 'Palmolein oil', aliases: ['palm oil', 'refined palmolein oil', 'palm olein'], functions: ['Cooking oil'], description: 'Oil from palm fruit. Higher in saturated fat than most liquid cooking oils; commonly used for crunch and shelf life.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Rice bran oil', aliases: ['refined rice bran oil'], functions: ['Cooking oil'], description: 'Cooking oil from the outer layer of rice grain; mostly unsaturated fats with natural antioxidants (oryzanol).', isVegan: true, isVegetarian: true },
    { canonicalName: 'Sunflower oil', aliases: ['refined sunflower oil'], functions: ['Cooking oil'], description: 'Light plant oil lower in saturated fat and rich in vitamin E.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Mustard oil', aliases: ['kachi ghani mustard oil', 'sarson oil'], functions: ['Cooking oil'], description: 'Traditional Indian cooking oil rich in monounsaturated fats.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Coconut oil', aliases: ['virgin coconut oil'], functions: ['Cooking oil'], description: 'Plant oil very high in saturated fat; widely used in regional Indian cooking.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Ghee', aliases: ['clarified butter', 'cow ghee', 'buffalo ghee'], functions: ['Fat', 'Flavouring'], description: 'Clarified milk fat used in Indian cooking. Rich in flavour and high in saturated fat.', isVegan: false, isVegetarian: true, allergenTags: ['milk'] },
    { canonicalName: 'Spices & condiments', aliases: ['spices and condiments', 'mixed spices', 'masala', 'spices'], functions: ['Seasoning'], description: 'A blend of dried herbs, spices, and seasonings added for taste and aroma.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Spices extract', aliases: ['spice extract', 'spice extracts', 'oleoresin'], functions: ['Flavouring'], description: 'Concentrated natural flavour extracted from whole spices.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Onion powder', aliases: ['dehydrated onion', 'onion'], functions: ['Seasoning'], description: 'Dried and ground onion used for savoury flavour.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Chilli powder', aliases: ['red chilli powder', 'chili powder', 'lal mirch'], functions: ['Spice'], description: 'Ground dried red chillies adding heat and colour.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Dried mango powder', aliases: ['amchur', 'amchoor', 'mango powder'], functions: ['Spice'], description: 'Tangy seasoning made from dried green mangoes.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Coriander seed powder', aliases: ['coriander powder', 'dhania powder', 'coriander'], functions: ['Spice'], description: 'Ground coriander seeds offering mild citrusy, earthy flavour.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Ginger powder', aliases: ['dry ginger powder', 'sonth', 'ginger'], functions: ['Spice'], description: 'Dried and ground ginger root for warmth and aroma.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Garlic powder', aliases: ['dehydrated garlic', 'garlic'], functions: ['Seasoning'], description: 'Dried and ground garlic for savoury depth.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Black pepper powder', aliases: ['black pepper', 'kali mirch'], functions: ['Spice'], description: 'Ground peppercorns adding mild heat and aroma.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Turmeric powder', aliases: ['turmeric', 'haldi'], functions: ['Spice', 'Natural colour'], description: 'Golden spice containing curcumin; adds warm flavour and natural yellow colour.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Cumin powder', aliases: ['cumin', 'jeera', 'jeera powder'], functions: ['Spice'], description: 'Earthy aromatic spice widely used across Indian foods.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Tomato powder', aliases: ['dehydrated tomato', 'tomato solids'], functions: ['Seasoning'], description: 'Dried and ground tomatoes for tangy, savoury taste.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Iodised salt', aliases: ['iodized salt', 'table salt', 'edible common salt', 'salt'], functions: ['Seasoning'], description: 'Salt fortified with iodine to prevent deficiency (standard under FSSAI). Too much salt raises blood pressure risk.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Black salt', aliases: ['kala namak', 'rock salt', 'sendha namak'], functions: ['Seasoning'], description: 'Mineral salt used for tangy taste in Indian snacks. Still counts toward your daily sodium limit.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Water', aliases: ['aqua', 'purified water', 'drinking water'], functions: ['Base'], description: 'Plain water — zero calories.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Rice', aliases: ['rice flour', 'white rice', 'basmati rice'], functions: ['Base grain'], description: 'Staple grain providing primarily carbohydrates for energy.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Whole wheat flour', aliases: ['atta', 'wholemeal wheat flour', 'chakki atta'], functions: ['Base grain'], description: 'Unrefined wheat flour with more fibre and nutrients than refined flour (maida).', isVegan: true, isVegetarian: true, allergenTags: ['wheat', 'gluten'] },
    { canonicalName: 'Refined wheat flour', aliases: ['maida', 'wheat flour', 'all purpose flour'], functions: ['Base grain'], description: 'Refined wheat flour with bran removed, so it has less fibre than whole wheat (atta).', isVegan: true, isVegetarian: true, allergenTags: ['wheat', 'gluten'] },
    { canonicalName: 'Gram flour', aliases: ['besan', 'chickpea flour'], functions: ['Base legume'], description: 'Protein- and fibre-rich flour made from ground chickpeas (chana).', isVegan: true, isVegetarian: true },
    { canonicalName: 'Oats', aliases: ['rolled oats', 'whole grain oats'], functions: ['Base grain'], description: 'Whole grain rich in soluble fibre and steady energy.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Corn starch', aliases: ['maize starch', 'cornstarch', 'corn flour'], functions: ['Thickener'], description: 'Starch from corn/maize used for thickening or crispness.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Maltodextrin', aliases: ['maize maltodextrin'], functions: ['Bulking agent'], description: 'Quick-digesting carb from starch used to carry flavours and improve texture.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Milk solids', aliases: ['skimmed milk powder', 'whole milk powder', 'milk powder'], functions: ['Dairy ingredient'], description: 'Concentrated milk providing protein, calcium, and creamy taste.', isVegan: false, isVegetarian: true, allergenTags: ['milk', 'lactose'] },
    { canonicalName: 'Cocoa solids', aliases: ['cocoa powder', 'cocoa'], functions: ['Flavouring'], description: 'Non-fat part of cocoa beans giving chocolate flavour and natural antioxidants.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Jaggery', aliases: ['gur', 'cane jaggery'], functions: ['Sweetener'], description: 'Unrefined cane sugar. Still counts toward your daily added sugar limit.', isVegan: true, isVegetarian: true },
    { canonicalName: 'Honey', aliases: ['natural honey'], functions: ['Sweetener'], description: 'Natural sweetener made by bees. Still counts toward your daily free sugar limit.', isVegan: false, isVegetarian: true },
    { canonicalName: 'Peanuts', aliases: ['groundnuts', 'roasted peanuts', 'peanut'], functions: ['Nut/Legume'], description: 'Source of protein and healthy fats; a major food allergen.', isVegan: true, isVegetarian: true, allergenTags: ['peanut'] },
    { canonicalName: 'Almonds', aliases: ['almond', 'badam'], functions: ['Tree nut'], description: 'Nutrient-dense nut rich in healthy fats, vitamin E, and fibre.', isVegan: true, isVegetarian: true, allergenTags: ['tree nut', 'almond'] },
    { canonicalName: 'Cashews', aliases: ['cashew', 'kaju'], functions: ['Tree nut'], description: 'Nut offering healthy fats and minerals; common allergen.', isVegan: true, isVegetarian: true, allergenTags: ['tree nut', 'cashew'] },
  ];

  for (const cf of commonFoods) {
    await prisma.ingredient.upsert({
      where: { canonicalName: cf.canonicalName },
      update: {
        aliases: cf.aliases,
        functions: cf.functions,
        description: cf.description,
        isVegan: cf.isVegan,
        isVegetarian: cf.isVegetarian,
        allergenTags: cf.allergenTags ?? [],
      },
      create: {
        canonicalName: cf.canonicalName,
        aliases: cf.aliases,
        kind: 'FOOD_INGREDIENT',
        functions: cf.functions,
        description: cf.description,
        isVegan: cf.isVegan,
        isVegetarian: cf.isVegetarian,
        allergenTags: cf.allergenTags ?? [],
      },
    });
  }

  // 4. Seed Cosmetic INCI Ingredients
  const cosmetics = [
    {
      canonicalName: 'Aqua',
      inciName: 'Aqua',
      aliases: ['water', 'purified water', 'eau'],
      functions: ['Solvent'],
      description: 'Water solvent forming the base of most aqueous cosmetic products.',
      hazardClass: 'NONE',
      irritationPotential: 'NONE',
      allergenFlag: false,
      isFragranceAllergen: false,
      regulatoryStatus: 'PERMITTED',
      evidenceGrade: 'STRONG' as const,
      refKey: null,
      claim: '',
      direction: 'NEUTRAL' as const,
      restrictions: {},
      contestedNote: null,
    },
    {
      canonicalName: 'Glycerin',
      inciName: 'Glycerin',
      aliases: ['glycerol', 'vegetable glycerin'],
      functions: ['Humectant', 'Skin conditioning'],
      description: 'Well-studied humectant that draws moisture into the skin barrier.',
      hazardClass: 'NONE',
      irritationPotential: 'NONE',
      allergenFlag: false,
      isFragranceAllergen: false,
      regulatoryStatus: 'PERMITTED',
      evidenceGrade: 'STRONG' as const,
      refKey: 'cir-glycerin-2019',
      claim: 'Considered safe as used in cosmetic products.',
      direction: 'POSITIVE' as const,
      restrictions: {},
      contestedNote: null,
    },
    {
      canonicalName: 'Niacinamide',
      inciName: 'Niacinamide',
      aliases: ['vitamin b3', 'nicotinamide'],
      functions: ['Skin conditioning', 'Smoothing'],
      description: 'Form of vitamin B3 used widely in skincare formulations.',
      hazardClass: 'NONE',
      irritationPotential: 'LOW',
      allergenFlag: false,
      isFragranceAllergen: false,
      regulatoryStatus: 'PERMITTED',
      evidenceGrade: 'STRONG' as const,
      refKey: 'cir-niacinamide-2005',
      claim: 'Safe as used in cosmetic formulations.',
      direction: 'POSITIVE' as const,
      restrictions: {},
      contestedNote: null,
    },
    {
      canonicalName: 'Phenoxyethanol',
      inciName: 'Phenoxyethanol',
      aliases: ['2-phenoxyethanol'],
      functions: ['Preservative'],
      description: 'Broad-spectrum cosmetic preservative.',
      hazardClass: 'DEBATED',
      irritationPotential: 'LOW',
      allergenFlag: false,
      isFragranceAllergen: false,
      regulatoryStatus: 'RESTRICTED',
      evidenceGrade: 'CONFLICTING' as const,
      refKey: 'sccs-phenoxyethanol-2016',
      claim: 'Safe up to 1.0% in EU cosmetic regulations; exact % is not shown on labels.',
      direction: 'CONTESTED' as const,
      restrictions: { EU_Annex_V: 'Max 1.0%' },
      contestedNote:
        'Safe up to 1.0% per SCCS; some groups advise caution for infants on leave-on products. Concentration is unknown from label alone.',
    },
    {
      canonicalName: 'Sodium Lauryl Sulfate',
      inciName: 'Sodium Lauryl Sulfate',
      aliases: ['sls'],
      functions: ['Surfactant', 'Cleansing'],
      description: 'Anionic surfactant that produces foam; irritation depends on exposure time and concentration.',
      hazardClass: 'MODERATE',
      irritationPotential: 'MODERATE',
      allergenFlag: false,
      isFragranceAllergen: false,
      regulatoryStatus: 'PERMITTED',
      evidenceGrade: 'STRONG' as const,
      refKey: 'cir-sls-2015',
      claim: 'Safe in brief rinse-off products; potentially irritating in prolonged leave-on use.',
      direction: 'CONCERN' as const,
      restrictions: {},
      contestedNote: null,
    },
    {
      canonicalName: 'Linalool',
      inciName: 'Linalool',
      aliases: [],
      functions: ['Fragrance'],
      description: 'Naturally occurring fragrance compound; oxidizes to form skin sensitizers.',
      hazardClass: 'LOW',
      irritationPotential: 'LOW',
      allergenFlag: true,
      isFragranceAllergen: true,
      regulatoryStatus: 'RESTRICTED',
      evidenceGrade: 'STRONG' as const,
      refKey: 'eu-cosing-fragrance',
      claim: 'Declarable fragrance allergen in EU Annex III.',
      direction: 'CONCERN' as const,
      restrictions: { EU_Annex_III: 'Mandatory label disclosure above 0.001% leave-on / 0.01% rinse-off' },
      contestedNote: null,
    },
    {
      canonicalName: 'Limonene',
      inciName: 'Limonene',
      aliases: ['d-limonene'],
      functions: ['Fragrance', 'Solvent'],
      description: 'Citrus-derived fragrance component; declarable allergen.',
      hazardClass: 'LOW',
      irritationPotential: 'LOW',
      allergenFlag: true,
      isFragranceAllergen: true,
      regulatoryStatus: 'RESTRICTED',
      evidenceGrade: 'STRONG' as const,
      refKey: 'eu-cosing-fragrance',
      claim: 'Declarable fragrance allergen in EU Annex III.',
      direction: 'CONCERN' as const,
      restrictions: { EU_Annex_III: 'Mandatory label disclosure above threshold' },
      contestedNote: null,
    },
    {
      canonicalName: 'Hydroquinone',
      inciName: 'Hydroquinone',
      aliases: ['1,4-benzenediol'],
      functions: ['Skin bleaching (prohibited)'],
      description: 'Depigmenting agent prohibited in general OTC cosmetic products in the EU.',
      hazardClass: 'HIGH',
      irritationPotential: 'HIGH',
      allergenFlag: true,
      isFragranceAllergen: false,
      regulatoryStatus: 'BANNED',
      evidenceGrade: 'STRONG' as const,
      refKey: 'eu-cosing-hydroquinone',
      claim: 'Prohibited in general cosmetic products under EU Annex II.',
      direction: 'CONCERN' as const,
      restrictions: { EU_Annex_II: 'Prohibited in OTC cosmetics' },
      contestedNote: null,
    },
  ];

  for (const item of cosmetics) {
    const ing = await prisma.ingredient.upsert({
      where: { canonicalName: item.canonicalName },
      update: { inciName: item.inciName, aliases: item.aliases },
      create: {
        canonicalName: item.canonicalName,
        inciName: item.inciName,
        aliases: item.aliases,
        kind: 'COSMETIC',
        functions: item.functions,
        allergenTags: item.allergenFlag ? [item.canonicalName.toLowerCase()] : [],
        description: item.description,
      },
    });

    await prisma.cosmeticIngredientInfo.upsert({
      where: { ingredientId: ing.id },
      update: {
        hazardClass: item.hazardClass,
        regulatoryStatus: item.regulatoryStatus,
        restrictions: item.restrictions,
        contestedNote: item.contestedNote,
      },
      create: {
        ingredientId: ing.id,
        hazardClass: item.hazardClass,
        irritationPotential: item.irritationPotential,
        allergenFlag: item.allergenFlag,
        isFragranceAllergen: item.isFragranceAllergen,
        regulatoryStatus: item.regulatoryStatus,
        restrictions: item.restrictions,
        evidenceGrade: item.evidenceGrade,
        contestedNote: item.contestedNote,
      },
    });

    if (item.refKey && refMap.has(item.refKey)) {
      await prisma.ingredientReference.upsert({
        where: {
          ingredientId_referenceId: {
            ingredientId: ing.id,
            referenceId: refMap.get(item.refKey)!,
          },
        },
        update: {},
        create: {
          ingredientId: ing.id,
          referenceId: refMap.get(item.refKey)!,
          claim: item.claim,
          direction: item.direction,
        },
      });
    }
  }

  // 5. Optional Admin user (only when explicitly supplied via env)
  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminEmail && adminPassword && adminPassword.length >= 8) {
    const hash = await argon2.hash(adminPassword, { type: argon2.argon2id });
    await prisma.user.upsert({
      where: { email: adminEmail },
      update: { role: 'ADMIN' },
      create: {
        email: adminEmail,
        passwordHash: hash,
        name: 'AROGYA Admin',
        role: 'ADMIN',
        locale: 'en',
        dietaryPrefs: {},
      },
    });
    console.log(`Seeded admin account: ${adminEmail}`);
  }

  console.log('Seed completed (reference data only; zero fabricated products).');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
