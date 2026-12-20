# AROGYA — Data Sources, Licenses & Attribution

## External Product Databases

### Open Food Facts (OFF)
- **URL:** https://world.openfoodfacts.org
- **Database License:** Open Database License (ODbL 1.0)
- **Contents License:** Database Contents License (DbCL 1.0)
- **Product Images:** Generally Creative Commons Attribution-ShareAlike (CC BY-SA 3.0 / 4.0)
- **Obligations:**
  - Display attribution to Open Food Facts on product pages derived from OFF.
  - Retain `source = 'OFF'` and `sourceUrl` per record.
  - Any publicly redistributed derived database must comply with ODbL share-alike obligations.
  - Respect API rate limits, send a descriptive `User-Agent`, and use nightly data dumps for bulk processing.

### Open Beauty Facts (OBF)
- **URL:** https://world.openbeautyfacts.org
- **Database License:** Open Database License (ODbL 1.0)
- **Contents License:** Database Contents License (DbCL 1.0)
- **Product Images:** Generally Creative Commons Attribution-ShareAlike (CC BY-SA)
- **Obligations:** Same attribution, provenance retention, share-alike, and API etiquette as Open Food Facts.

## Scientific & Regulatory Reference Organizations
AROGYA's starter seed script references publicly published documents and classifications from:
- **EFSA** (European Food Safety Authority) — food additive re-evaluations & opinions.
- **JECFA / WHO** (Joint FAO/WHO Expert Committee on Food Additives) — ADI & evaluations.
- **IARC** (International Agency for Research on Cancer) — hazard monograph classifications.
- **EU CosIng / SCCS** (Scientific Committee on Consumer Safety) — cosmetic ingredient annexes & opinions.
- **CIR** (Cosmetic Ingredient Review) — safety assessments.
- **FSSAI** (Food Safety and Standards Authority of India) — Indian food additive INS codes & labeling norms.
- **BIS / CDSCO** (Bureau of Indian Standards / Central Drugs Standard Control Organisation) — Indian cosmetic standards.

## Scoring Algorithm Reference
- **Nutri-Score 2023 Updated Algorithm:** Scientific Committee of the Nutri-Score (Update of the Nutri-Score algorithm, 2022 general foods / fats & oils / cheese, 2023 beverages). Used as the open nutrient-profiling basis for AROGYA's nutritional quality sub-score, clearly cited in `docs/SCORING.md` and the UI "How this score was calculated" panel.

## Third-Party Fonts
- **Fraunces**, **Inter**, **Noto Sans Devanagari**, **Noto Sans Bengali** (Google Fonts / SIL Open Font License 1.1).

## Originality Statement
AROGYA has its own original visual identity, forest/mint palette, copy, UI components, and scoring methodology. It does not copy Yuka branding, assets, wording, or score equivalence claims, nor does it copy the mood-reference Dribbble shot artwork or placeholder numbers.
