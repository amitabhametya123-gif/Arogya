import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, ApiError } from '../../lib/api.js';
import { EditableTextReview } from '../../components/domain/ScannerAndProduct.js';
import {
  FactorList,
  IngredientCard,
  MacroDonut,
  NutrientBar,
  type DisplayFactor,
  type IngredientCardItem,
} from '../../components/domain/AnalysisComponents.js';
import {
  CompletenessMeter,
  DisclaimerBanner,
  IntegrationNotice,
  RatingBadge,
  ScanProcessingCard,
  ScoreRing,
} from '../../components/domain/ScorePrimitives.js';
import { Badge, Button, Card, ErrorState, Input, Skeleton, Tabs } from '../../components/ui/index.js';

interface NutritionFields {
  energyKcal?: number | null;
  energyKj?: number | null;
  fat?: number | null;
  saturatedFat?: number | null;
  carbs?: number | null;
  sugars?: number | null;
  addedSugars?: number | null;
  protein?: number | null;
  fibre?: number | null;
  salt?: number | null;
  sodium?: number | null;
}

interface ScanPayload {
  id: string;
  status: string;
  progressStage?: string | null;
  detectedProductType: 'FOOD' | 'COSMETIC' | null;
  cosmeticForm?: string | null;
  foodCategoryVariant?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
  metadata?: {
    brandName?: string | null;
    productName?: string | null;
    category?: string | null;
    packSize?: string | null;
    usageVerdict?: string | null;
    editedText?: string;
    rawOcrText?: string;
    organicClaimConfirmed?: boolean;
    detectedNutrition?: NutritionFields | null;
    detectedNutritionBasis?: string | null;
    editedNutrition?: NutritionFields | null;
    claims?: string[];
    ingredientCards?: IngredientCardItem[];
    contains?: string[];
    mayContain?: string[];
    aiStructured?: {
      brandName?: string | null;
      productName?: string | null;
      category?: string | null;
      packSize?: string | null;
      usageVerdict?: string | null;
      ingredients?: string[];
      claims?: string[];
      nutrition?: NutritionFields;
      nutritionBasis?: string | null;
      confidence?: number;
      modelVersion?: string;
    } | null;
    segmented?: {
      detectedLanguage?: string;
      detectedNutrition?: NutritionFields;
      detectedNutritionBasis?: string | null;
    };
  };
  images: Array<{
    id: string;
    ocrResult?: {
      rawText: string;
      editedText?: string | null;
      blocks?: Array<{ text: string; confidence: number }>;
    } | null;
  }>;
  analysisResults: Array<{
    totalScore: number | null;
    rating: string;
    ruleSetVersion: string;
    completeness: number;
    explanation: string;
    subScores: Array<{
      key: string;
      label: string;
      rawScore: number | null;
      effectiveWeight: number;
      available: boolean;
      basis: string;
    }>;
    positives: DisplayFactor[];
    concerns: DisplayFactor[];
    missingInfo: string[];
    allergenNotices: string[];
    calculationSteps: string[];
    dataSources: string[];
  }>;
}

const toOptNum = (v: string): number | undefined => {
  const trimmed = v.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

export function ScanIngredientsAnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const scanQuery = useQuery({
    queryKey: ['scan', id],
    queryFn: () => api.get<ScanPayload>(`/scans/${id}`),
    refetchInterval: (q) =>
      q.state.data && ['UPLOADED', 'PROCESSING'].includes(q.state.data.status) ? 800 : false,
  });

  const [editedText, setEditedText] = useState('');
  const [productType, setProductType] = useState<'FOOD' | 'COSMETIC'>('FOOD');
  const [cosmeticForm, setCosmeticForm] = useState<'LEAVE_ON' | 'RINSE_OFF' | 'LIP' | 'EYE' | 'BABY'>('LEAVE_ON');
  const [energyKcal, setEnergyKcal] = useState('');
  const [fat, setFat] = useState('');
  const [saturatedFat, setSaturatedFat] = useState('');
  const [carbs, setCarbs] = useState('');
  const [sugars, setSugars] = useState('');
  const [protein, setProtein] = useState('');
  const [fibre, setFibre] = useState('');
  const [salt, setSalt] = useState('');
  const [sodiumMg, setSodiumMg] = useState('');
  const [organicConfirmed, setOrganicConfirmed] = useState(false);
  const [filter, setFilter] = useState<'all' | 'concerns' | 'allergens' | 'additives' | 'unrecognized'>('all');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCalc, setShowCalc] = useState(false);
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [hydratedId, setHydratedId] = useState<string | null>(null);

  useEffect(() => {
    setEditedText('');
    setProductType('FOOD');
    setCosmeticForm('LEAVE_ON');
    setEnergyKcal('');
    setFat('');
    setSaturatedFat('');
    setCarbs('');
    setSugars('');
    setProtein('');
    setFibre('');
    setSalt('');
    setSodiumMg('');
    setOrganicConfirmed(false);
    setFilter('all');
    setError(null);
    setShowCalc(false);
    setShowRawOcr(false);
    setHydratedId(null);
  }, [id]);

  useEffect(() => {
    const scan = scanQuery.data;
    if (!scan || ['UPLOADED', 'PROCESSING'].includes(scan.status)) return;
    if (hydratedId === scan.id) return;

    const combinedOcr = scan.images
      .map((i) => i.ocrResult?.editedText ?? i.ocrResult?.rawText ?? '')
      .filter(Boolean)
      .join('\n');
    const aiIngredients =
      scan.metadata?.aiStructured?.ingredients && scan.metadata.aiStructured.ingredients.length > 0
        ? scan.metadata.aiStructured.ingredients.join(', ')
        : '';

    setEditedText(scan.metadata?.editedText || aiIngredients || combinedOcr || '');
    if (scan.detectedProductType) setProductType(scan.detectedProductType);

    const det =
      scan.metadata?.editedNutrition ??
      scan.metadata?.detectedNutrition ??
      scan.metadata?.aiStructured?.nutrition ??
      scan.metadata?.segmented?.detectedNutrition;
    if (det) {
      if (det.energyKcal != null) setEnergyKcal(String(det.energyKcal));
      if (det.fat != null) setFat(String(det.fat));
      if (det.saturatedFat != null) setSaturatedFat(String(det.saturatedFat));
      if (det.carbs != null) setCarbs(String(det.carbs));
      if (det.sugars != null) setSugars(String(det.sugars));
      if (det.protein != null) setProtein(String(det.protein));
      if (det.fibre != null) setFibre(String(det.fibre));
      if (det.salt != null) setSalt(String(det.salt));
      if (det.sodium != null) setSodiumMg(String(Math.round(det.sodium * 1000)));
    }
    if (scan.metadata?.organicClaimConfirmed !== undefined) {
      setOrganicConfirmed(Boolean(scan.metadata.organicClaimConfirmed));
    }
    setHydratedId(scan.id);
  }, [scanQuery.data, hydratedId]);

  const buildNutritionPayload = (): NutritionFields | undefined => {
    if (productType !== 'FOOD') return undefined;
    const sodG = toOptNum(sodiumMg) !== undefined ? Math.round((toOptNum(sodiumMg)! / 1000) * 10000) / 10000 : undefined;
    const saltVal = toOptNum(salt) ?? (sodG !== undefined ? Math.round(sodG * 2.5 * 1000) / 1000 : undefined);
    const nut: NutritionFields = {
      energyKcal: toOptNum(energyKcal),
      fat: toOptNum(fat),
      saturatedFat: toOptNum(saturatedFat),
      carbs: toOptNum(carbs),
      sugars: toOptNum(sugars),
      protein: toOptNum(protein),
      fibre: toOptNum(fibre),
      salt: saltVal,
      sodium: sodG,
    };
    return Object.values(nut).some((v) => v !== undefined) ? nut : undefined;
  };

  const runAnalysis = async () => {
    setError(null);
    setRunning(true);
    try {
      const nutrition = buildNutritionPayload();
      await api.post(`/scans/${id}/confirm`, {
        editedText,
        productType,
        cosmeticForm,
        nutrition,
        organicClaimConfirmed: organicConfirmed,
      });
      await qc.invalidateQueries({ queryKey: ['scan', id] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to analyze ingredients.');
    } finally {
      setRunning(false);
    }
  };

  if (scanQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48" />
      </div>
    );
  }

  if (scanQuery.isError || !scanQuery.data) {
    return <ErrorState message="Could not load ingredient scan." onRetry={() => scanQuery.refetch()} />;
  }

  const scan = scanQuery.data;
  const isProcessing = ['UPLOADED', 'PROCESSING'].includes(scan.status);
  const lowConfTokens = scan.images
    .flatMap((i) => i.ocrResult?.blocks ?? [])
    .filter((b) => b.confidence < 0.72)
    .map((b) => b.text)
    .slice(0, 20);

  const rawOcrText =
    scan.metadata?.rawOcrText ||
    scan.images
      .map((i) => i.ocrResult?.rawText ?? '')
      .filter(Boolean)
      .join('\n');

  const claims = scan.metadata?.claims ?? scan.metadata?.aiStructured?.claims ?? [];
  const basisLabel =
    scan.metadata?.detectedNutritionBasis === 'PER_100ML'
      ? 'per 100 ml'
      : scan.metadata?.detectedNutritionBasis === 'PER_SERVING'
      ? 'per serving (verify per 100 g/ml)'
      : 'per 100 g';

  const analysis = scan.analysisResults?.[0] ?? null;
  const cards = scan.metadata?.ingredientCards ?? [];

  const liveNut = buildNutritionPayload() ?? scan.metadata?.editedNutrition ?? scan.metadata?.detectedNutrition ?? null;

  const concernCount = cards.filter((c) => c.riskLevel === 'MODERATE' || c.riskLevel === 'HIGH' || c.riskLevel === 'DEBATED' || c.riskLevel === 'LOW').length;
  const allergenCount = cards.filter((c) => (c.allergens?.length ?? 0) > 0 || c.isFragranceAllergen).length;
  const additiveCount = cards.filter((c) => Boolean(c.eNumber || c.insNumber)).length;
  const unrecognizedCount = cards.filter((c) => c.status === 'UNRECOGNIZED' && !c.aiSummary).length;

  const filteredCards = cards.filter((c) => {
    if (filter === 'concerns') return c.riskLevel === 'MODERATE' || c.riskLevel === 'HIGH' || c.riskLevel === 'DEBATED' || c.riskLevel === 'LOW';
    if (filter === 'allergens') return (c.allergens?.length ?? 0) > 0 || c.isFragranceAllergen;
    if (filter === 'additives') return Boolean(c.eNumber || c.insNumber);
    if (filter === 'unrecognized') return c.status === 'UNRECOGNIZED' && !c.aiSummary;
    return true;
  });

  const brandName = scan.metadata?.brandName ?? scan.metadata?.aiStructured?.brandName ?? null;
  const productName = scan.metadata?.productName ?? scan.metadata?.aiStructured?.productName ?? null;
  const productCategory = scan.metadata?.category ?? scan.metadata?.aiStructured?.category ?? null;
  const packSize = scan.metadata?.packSize ?? scan.metadata?.aiStructured?.packSize ?? null;
  const usageVerdict = scan.metadata?.usageVerdict ?? scan.metadata?.aiStructured?.usageVerdict ?? null;
  const displayProductTitle = [brandName, productName].filter(Boolean).join(' ').trim();

  const subScoreChartData = (analysis?.subScores ?? [])
    .filter((s) => s.rawScore !== null)
    .map((s) => ({ name: s.label, score: s.rawScore ?? 0 }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {displayProductTitle || 'Ingredient Label Analysis'}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {displayProductTitle
            ? [productCategory, packSize, 'Review details below before scoring.'].filter(Boolean).join(' · ')
            : 'AI extracts only the product name, ingredients, and nutrition table. Review and confirm to see your full breakdown.'}
        </p>
      </div>

      {isProcessing ? (
        <div className="space-y-4">
          <ScanProcessingCard
            title="Reading your label…"
            stage={scan.progressStage}
            steps={[
              { key: 'checking_quality', label: 'Checking photo quality & orientation' },
              { key: 'structuring_label', label: 'Extracting ingredients & per-100 g nutrition' },
              { key: 'awaiting_review', label: 'Preparing your review screen' },
            ]}
          />
          <Card className="space-y-3 p-5 opacity-70">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-28 w-full" />
            <div className="grid grid-cols-3 gap-3">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          </Card>
        </div>
      ) : (
        <>
          {scan.failureMessage ? (
            <IntegrationNotice title={scan.failureCode ?? 'Notice'} message={scan.failureMessage} />
          ) : null}

          {/* Review editor */}
      <Card className="space-y-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-ink">Product type:</span>
            {(['FOOD', 'COSMETIC'] as const).map((t) => (
              <Button
                key={t}
                size="sm"
                variant={productType === t ? 'primary' : 'outline'}
                onClick={() => setProductType(t)}
              >
                {t === 'FOOD' ? 'Food' : 'Cosmetic'}
              </Button>
            ))}
          </div>
          {productType === 'COSMETIC' ? (
            <select
              aria-label="Cosmetic formulation type"
              value={cosmeticForm}
              onChange={(e) => setCosmeticForm(e.target.value as typeof cosmeticForm)}
              className="rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="LEAVE_ON">Leave-on</option>
              <option value="RINSE_OFF">Rinse-off</option>
              <option value="LIP">Lip product</option>
              <option value="EYE">Eye area</option>
              <option value="BABY">Baby care</option>
            </select>
          ) : scan.metadata?.aiStructured?.modelVersion ? (
            <Badge tone="mint">
              Structured by {scan.metadata.aiStructured.modelVersion}
            </Badge>
          ) : null}
        </div>

        <EditableTextReview
          value={editedText}
          onChange={setEditedText}
          lowConfidenceTokens={lowConfTokens}
        />

        {rawOcrText ? (
          <div>
            <button
              type="button"
              onClick={() => setShowRawOcr((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-accent"
            >
              {showRawOcr ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {showRawOcr ? 'Hide' : 'Show'} raw OCR text transcript
            </button>
            {showRawOcr ? (
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-subtle p-3 text-xs text-ink-muted">
                {rawOcrText}
              </pre>
            ) : null}
          </div>
        ) : null}

        {productType === 'FOOD' ? (
          <div className="space-y-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Confirmed nutrition {basisLabel} (leave blank if unavailable — never guessed)
              </p>
              {scan.metadata?.detectedNutritionBasis === 'PER_SERVING' ? (
                <Badge tone="caution">Check: detected per serving, enter per 100 g/ml if printed</Badge>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div>
                <label htmlFor="nut-kcal" className="mb-1 block text-[11px] text-ink-muted">Energy (kcal)</label>
                <Input id="nut-kcal" type="number" min="0" step="0.1" placeholder="kcal" value={energyKcal} onChange={(e) => setEnergyKcal(e.target.value)} />
              </div>
              <div>
                <label htmlFor="nut-fat" className="mb-1 block text-[11px] text-ink-muted">Total fat (g)</label>
                <Input id="nut-fat" type="number" min="0" step="0.1" placeholder="g" value={fat} onChange={(e) => setFat(e.target.value)} />
              </div>
              <div>
                <label htmlFor="nut-satfat" className="mb-1 block text-[11px] text-ink-muted">Sat. fat (g)</label>
                <Input id="nut-satfat" type="number" min="0" step="0.1" placeholder="g" value={saturatedFat} onChange={(e) => setSaturatedFat(e.target.value)} />
              </div>
              <div>
                <label htmlFor="nut-carbs" className="mb-1 block text-[11px] text-ink-muted">Carbs (g)</label>
                <Input id="nut-carbs" type="number" min="0" step="0.1" placeholder="g" value={carbs} onChange={(e) => setCarbs(e.target.value)} />
              </div>
              <div>
                <label htmlFor="nut-sugars" className="mb-1 block text-[11px] text-ink-muted">Sugars (g)</label>
                <Input id="nut-sugars" type="number" min="0" step="0.1" placeholder="g" value={sugars} onChange={(e) => setSugars(e.target.value)} />
              </div>
              <div>
                <label htmlFor="nut-protein" className="mb-1 block text-[11px] text-ink-muted">Protein (g)</label>
                <Input id="nut-protein" type="number" min="0" step="0.1" placeholder="g" value={protein} onChange={(e) => setProtein(e.target.value)} />
              </div>
              <div>
                <label htmlFor="nut-fibre" className="mb-1 block text-[11px] text-ink-muted">Fibre (g)</label>
                <Input id="nut-fibre" type="number" min="0" step="0.1" placeholder="g" value={fibre} onChange={(e) => setFibre(e.target.value)} />
              </div>
              <div>
                <label htmlFor="nut-sodium" className="mb-1 block text-[11px] text-ink-muted">Sodium (mg)</label>
                <Input id="nut-sodium" type="number" min="0" step="1" placeholder="mg" value={sodiumMg} onChange={(e) => setSodiumMg(e.target.value)} />
              </div>
              <div>
                <label htmlFor="nut-salt" className="mb-1 block text-[11px] text-ink-muted">Salt (g, auto if sodium)</label>
                <Input id="nut-salt" type="number" min="0" step="0.01" placeholder="auto" value={salt} onChange={(e) => setSalt(e.target.value)} />
              </div>
            </div>
            <label className="mt-1 inline-flex items-start gap-2 text-xs text-ink-muted">
              <input
                type="checkbox"
                checked={organicConfirmed}
                onChange={(e) => setOrganicConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-line accent-forest-700"
              />
              <span>
                <strong className="font-medium text-ink">Jaivik Bharat / India Organic certified</strong>
                <span className="block text-[11px] text-ink-subtle">
                  Only tick if you see the official FSSAI Jaivik Bharat, NPOP (India Organic), or PGS-India logo on the pack. (Excluded from score if unticked.)
                </span>
              </span>
            </label>
          </div>
        ) : null}

        {error ? <ErrorState message={error} onRetry={() => setError(null)} /> : null}

        <div className="flex justify-end">
          <Button onClick={runAnalysis} disabled={running || !editedText.trim()}>
            {running ? 'Analyzing…' : analysis ? 'Re-run analysis' : 'Confirm & analyze ingredients'}
          </Button>
        </div>
      </Card>

      {/* Yuka-style Detailed Score & Breakdown */}
      {analysis ? (
        <div className="space-y-5">
          <Card className="p-6">
            <div className="grid items-center gap-6 md:grid-cols-[auto_1fr]">
              <div className="flex flex-col items-center gap-2">
                <ScoreRing score={analysis.totalScore} rating={analysis.rating} size={144} />
                <RatingBadge rating={analysis.rating} />
              </div>
              <div className="space-y-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">{productType === 'FOOD' ? 'Food' : 'Cosmetic'}</Badge>
                    {productCategory ? <Badge tone="neutral">{productCategory}</Badge> : null}
                    {packSize ? <Badge tone="neutral">{packSize}</Badge> : null}
                    {claims.slice(0, 3).map((cl) => (
                      <Badge key={cl} tone="mint">{cl}</Badge>
                    ))}
                  </div>
                  {displayProductTitle ? (
                    <h2 className="mt-2 font-display text-xl font-semibold text-ink">
                      {displayProductTitle}
                    </h2>
                  ) : null}
                  <p className="mt-1 text-sm font-medium leading-relaxed text-ink-muted">{analysis.explanation}</p>
                  {usageVerdict ? (
                    <div className="mt-3 rounded-lg border border-accent-border bg-accent-soft px-3.5 py-2.5 text-sm text-ink">
                      <span className="font-semibold text-accent">Takeaway: </span>
                      {usageVerdict}
                      <span className="mt-0.5 block text-[11px] text-ink-subtle">
                        AI consumption note based on pack info (not medical advice).
                      </span>
                    </div>
                  ) : null}
                </div>
                <CompletenessMeter completeness={analysis.completeness} />
                {subScoreChartData.length > 0 ? (
                  <div className="h-32" role="img" aria-label="Sub-score breakdown chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={subScoreChartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                        <XAxis type="number" domain={[0, 100]} hide />
                        <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="score" fill="var(--forest-700)" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowCalc((v) => !v)}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  {showCalc ? 'Hide' : 'See'} how this score works
                </button>
                {showCalc ? (
                  <div className="space-y-2 rounded-lg border border-line bg-subtle/60 p-3 text-xs text-ink-muted">
                    <ul className="space-y-1">
                      {analysis.calculationSteps.map((step, i) => (
                        <li key={i}>• {step}</li>
                      ))}
                    </ul>
                    {analysis.dataSources.length > 0 ? (
                      <p className="border-t border-line pt-2 text-[11px] text-ink-subtle">
                        Sources: {analysis.dataSources.join(' · ')}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
            <DisclaimerBanner className="mt-5" />
          </Card>

          {/* Yuka-style Negatives & Positives breakdown */}
          <div className="grid gap-4 md:grid-cols-2">
            <FactorList title="Concerns / Negatives" items={analysis.concerns} variant="concern" />
            <FactorList title="Positives / Strengths" items={analysis.positives} variant="positive" />
          </div>

          {/* Full Nutrition Facts Card (Yuka-style % RI bars + Macro Donut) */}
          {productType === 'FOOD' && liveNut ? (
            <Card className="space-y-5 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-xl font-semibold text-ink">
                  Nutrition Breakdown
                </h2>
                <Badge tone="neutral">Per 100 g/ml · % Adult Reference Intake</Badge>
              </div>
              <MacroDonut
                carbs={liveNut.carbs}
                fat={liveNut.fat}
                protein={liveNut.protein}
                fibre={liveNut.fibre}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <NutrientBar label="Energy" field="energyKcal" value={liveNut.energyKcal} unit="kcal" provenance="label_ocr_confirmed" />
                <NutrientBar label="Total Fat" field="fat" value={liveNut.fat} provenance="label_ocr_confirmed" />
                <NutrientBar label="Saturated Fat" field="saturatedFat" value={liveNut.saturatedFat} provenance="label_ocr_confirmed" />
                <NutrientBar label="Carbohydrates" field="carbs" value={liveNut.carbs} provenance="label_ocr_confirmed" />
                <NutrientBar label="Sugars" field="sugars" value={liveNut.sugars} provenance="label_ocr_confirmed" />
                <NutrientBar label="Salt" field="salt" value={liveNut.salt} provenance="label_ocr_confirmed" />
                <NutrientBar label="Sodium" field="sodium" value={liveNut.sodium} provenance="label_ocr_confirmed" />
                <NutrientBar label="Protein" field="protein" value={liveNut.protein} provenance="label_ocr_confirmed" invertGood />
                <NutrientBar label="Dietary Fibre" field="fibre" value={liveNut.fibre} provenance="label_ocr_confirmed" invertGood />
              </div>
            </Card>
          ) : null}

          {analysis.allergenNotices.length > 0 ? (
            <Card className="border-caution bg-caution-bg p-4">
              <p className="text-sm font-semibold text-caution-ink">
                Allergen &amp; fragrance notices (reported separately from score)
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {analysis.allergenNotices.map((a) => (
                  <Badge key={a} tone="caution">
                    {a}
                  </Badge>
                ))}
              </div>
            </Card>
          ) : null}

          {analysis.missingInfo.length > 0 ? (
            <Card className="p-4">
              <h3 className="text-sm font-semibold text-ink">Missing information</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink-muted">
                {analysis.missingInfo.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </Card>
          ) : null}

          {/* Ordered Ingredient Cards */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-semibold text-ink">
                Ingredients &amp; Additives ({cards.length})
              </h2>
            </div>
            <Tabs
              tabs={[
                { id: 'all', label: 'All', count: cards.length },
                { id: 'concerns', label: 'Concerns', count: concernCount },
                { id: 'allergens', label: 'Allergens', count: allergenCount },
                { id: 'additives', label: 'Additives', count: additiveCount },
                { id: 'unrecognized', label: 'Not in DB', count: unrecognizedCount },
              ]}
              active={filter}
              onChange={(id) => setFilter(id as typeof filter)}
            />
            <div className="space-y-3">
              {filteredCards.length === 0 ? (
                <Card className="p-6 text-center text-sm text-ink-muted">
                  No ingredients match the “{filter}” filter.
                </Card>
              ) : (
                filteredCards.map((item) => (
                  <IngredientCard key={`${item.position}-${item.rawText}`} item={item} />
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
        </>
      )}
    </div>
  );
}
