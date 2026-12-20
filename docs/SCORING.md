# AROGYA — Scoring Methodology

> **Disclaimer:** "This score is an informational estimate based on available data and is not medical advice or a diagnosis."

AROGYA uses **two completely separate, original, versioned scoring methodologies**—one for **food** and one for **cosmetics**. Both live as pure, zero-I/O functions in `packages/shared/src/scoring/`.

## Rating Categories (Both Food & Cosmetic)
| Score Range | Rating | Paired Icon & Text |
| --- | --- | --- |
| 75–100 | **Excellent** | Check circle + “Excellent” (forest green) |
| 50–74 | **Good** | Sparkles + “Good” (mint green) |
| 25–49 | **Poor** | Warning triangle + “Poor” (caution yellow) |
| 0–24 | **Bad** | X circle + “Bad” (danger red) |
| Below min completeness | **Insufficient data** | Help circle + “Insufficient data” (neutral) |

---

## 1. Food Score (`food-v1.0.0`)
Default weighting (AROGYA's own configurable design choice):
- **Nutritional quality — 60%**
  - Uses the **2023 updated Nutri-Score nutrient-profiling algorithm** across four category variants:
    1. `GENERAL` (solid foods; N≥11 protein cap applies)
    2. `CHEESE` (exempt from N≥11 protein cap)
    3. `FATS_OILS_NUTS` (energy from saturated fat & sat/total ratio)
    4. `BEVERAGE` (plain water = Grade A; non-nutritive sweeteners add **+4 penalty points**)
  - Converts raw points to a 0–100 sub-score via documented linear mapping.
  - Core fields (energy, saturated fat, sugars, salt/sodium) are **never imputed**. Missing core values mark nutrition unavailable.
- **Additives — 30%**
  - Starts at `100` and deducts configurable penalties per risk level (`LOW`: 5 capped at 20 total; `MODERATE`: 18 capped at 54 total; `HIGH`: 45).
  - `UNKNOWN` additives are flagged in `missingInfo` and **never silently penalized**.
  - **Override:** Presence of a `HIGH`-risk additive caps the rating at `POOR`.
- **Verified organic — 10%**
  - Included ONLY when organic certification is verified from the database or a confirmed label claim. Otherwise excluded and its weight is redistributed proportionally so effective weights sum to `1.0`.

## 2. Cosmetic Score (`cosmetic-v1.0.0`)
Completely independent from food nutrition scoring:
- **Ingredient hazard evidence — 50%:** Weighted by documented hazard class (`NONE/LOW/MODERATE/HIGH/DEBATED`), list position proxy (top/middle/bottom third), and evidence quality multiplier (`STRONG: 1.0`, `LIMITED: 0.65`, `CONFLICTING: 0.45`, `NONE: 0.0`).
- **Regulatory status — 30%:** Penalties for `RESTRICTED` (EU Annex III–VI, BIS/CDSCO) and `BANNED` (EU Annex II / prohibited). **Override:** `BANNED` caps rating at `BAD`.
- **Exposure & formulation context — 20%:** Adjusts hazard penalties by product form (`RINSE_OFF: 0.65×`, `LEAVE_ON: 1.0×`, `LIP/EYE: 1.15×`, `BABY: 1.25×`).
- **Allergens & fragrance allergens:** Listed separately from the score with clear notices.
- **Hazard vs. Risk:** Where exact concentration is unknown from the label, the UI explicitly notes that risk cannot be determined from the label alone.

## Missing Data & Provenance
- Every nutrition value carries a provenance tag: `database`, `label_ocr_confirmed`, `user_entered`, or `estimate`.
- Fields marked `estimate` are **excluded from the score by default** unless the user opts in.
- If data completeness falls below `50%` (configurable), the score returns `null` with rating `INSUFFICIENT_DATA`.

## Rule Set Governance
Published `ScoringRuleSet` versions are immutable. Admins create `DRAFT` versions, preview score deltas on sample products via `/api/v1/admin/scoring-rules/:id/preview`, and publish to activate while archiving the previous version. Every `AnalysisResult` records the exact `ruleSetVersion` used.
