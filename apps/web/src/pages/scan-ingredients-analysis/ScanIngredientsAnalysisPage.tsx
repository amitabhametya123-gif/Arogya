import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../../lib/api.js';
import { EditableTextReview } from '../../components/domain/ScannerAndProduct.js';
import {
  FactorList,
  IngredientCard,
  type DisplayFactor,
  type IngredientCardItem,
} from '../../components/domain/AnalysisComponents.js';
import {
  CompletenessMeter,
  DisclaimerBanner,
  IntegrationNotice,
  RatingBadge,
  ScoreRing,
} from '../../components/domain/ScorePrimitives.js';
import { Badge, Button, Card, ErrorState, Input, Skeleton, Tabs } from '../../components/ui/index.js';

interface ScanPayload {
  id: string;
  status: string;
  detectedProductType: 'FOOD' | 'COSMETIC' | null;
  cosmeticForm?: string | null;
  foodCategoryVariant?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
  metadata?: {
    editedText?: string;
    barcode?: string | null;
    productId?: string | null;
    lookupSource?: string | null;
    ingredientCards?: IngredientCardItem[];
    contains?: string[];
    mayContain?: string[];
    segmented?: {
      detectedLanguage?: string;
      detectedNutrition?: Record<string, number | null>;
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

export function ScanIngredientsAnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const scanQuery = useQuery({
    queryKey: ['scan', id],
    queryFn: () => api.get<ScanPayload>(`/scans/${id}`),
    refetchInterval: (q) =>
      q.state.data && ['UPLOADED', 'PROCESSING'].includes(q.state.data.status) ? 1500 : false,
  });

  const [editedText, setEditedText] = useState('');
  const [productType, setProductType] = useState<'FOOD' | 'COSMETIC'>('FOOD');
  const [barcode, setBarcode] = useState('');
  const [productName, setProductName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [cosmeticForm, setCosmeticForm] = useState<'LEAVE_ON' | 'RINSE_OFF' | 'LIP' | 'EYE' | 'BABY'>('LEAVE_ON');
  const [energyKcal, setEnergyKcal] = useState('');
  const [sugars, setSugars] = useState('');
  const [saturatedFat, setSaturatedFat] = useState('');
  const [salt, setSalt] = useState('');
  const [protein, setProtein] = useState('');
  const [fibre, setFibre] = useState('');
  const [organicConfirmed, setOrganicConfirmed] = useState(false);
  const [filter, setFilter] = useState<'all' | 'concerns' | 'allergens' | 'additives' | 'unrecognized'>('all');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCalc, setShowCalc] = useState(false);

  useEffect(() => {
    const scan = scanQuery.data;
    if (!scan) return;
    const combinedOcr = scan.images
      .map((i) => i.ocrResult?.editedText ?? i.ocrResult?.rawText ?? '')
      .filter(Boolean)
      .join('\n');
    if (!editedText && (scan.metadata?.editedText || combinedOcr)) {
      setEditedText(scan.metadata?.editedText ?? combinedOcr);
    }
    if (scan.detectedProductType) setProductType(scan.detectedProductType);
    if (!barcode && scan.metadata?.barcode) setBarcode(scan.metadata.barcode);
    const det = scan.metadata?.segmented?.detectedNutrition;
    if (det) {
      if (det.energyKcal != null && !energyKcal) setEnergyKcal(String(det.energyKcal));
      if (det.sugars != null && !sugars) setSugars(String(det.sugars));
      if (det.saturatedFat != null && !saturatedFat) setSaturatedFat(String(det.saturatedFat));
      if (det.salt != null && !salt) setSalt(String(det.salt));
      if (det.protein != null && !protein) setProtein(String(det.protein));
      if (det.fibre != null && !fibre) setFibre(String(det.fibre));
    }
  }, [scanQuery.data]);

  const runAnalysis = async () => {
    setError(null);
    setRunning(true);
    try {
      const toOptNum = (v: string) => {
        const trimmed = v.trim();
        if (!trimmed) return undefined;
        const n = Number(trimmed);
        return Number.isFinite(n) && n >= 0 ? n : undefined;
      };
      const nutrition =
        productType === 'FOOD'
          ? {
              energyKcal: toOptNum(energyKcal),
              sugars: toOptNum(sugars),
              saturatedFat: toOptNum(saturatedFat),
              salt: toOptNum(salt),
              protein: toOptNum(protein),
              fibre: toOptNum(fibre),
            }
          : undefined;
      const hasAnyNut =
        nutrition && Object.values(nutrition).some((v) => v !== undefined);

      await api.post(`/scans/${id}/confirm`, {
        editedText,
        productType,
        cosmeticForm,
        nutrition: hasAnyNut ? nutrition : undefined,
        organicClaimConfirmed: organicConfirmed,
        barcode: barcode.trim() || undefined,
        productName: productName.trim() || undefined,
        brandName: brandName.trim() || undefined,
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
  const lowConfTokens = scan.images
    .flatMap((i) => i.ocrResult?.blocks ?? [])
    .filter((b) => b.confidence < 0.72)
    .map((b) => b.text)
    .slice(0, 20);

  const analysis = scan.analysisResults?.[0] ?? null;
  const cards = scan.metadata?.ingredientCards ?? [];

  const filteredCards = cards.filter((c) => {
    if (filter === 'concerns') return c.riskLevel === 'MODERATE' || c.riskLevel === 'HIGH' || c.riskLevel === 'DEBATED';
    if (filter === 'allergens') return (c.allergens?.length ?? 0) > 0 || c.isFragranceAllergen;
    if (filter === 'additives') return Boolean(c.eNumber);
    if (filter === 'unrecognized') return c.status === 'UNRECOGNIZED';
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">
          Ingredient Label Analysis
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Review and correct the extracted label text below, verify food vs cosmetic, then run analysis.
        </p>
      </div>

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
              className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm text-ink"
            >
              <option value="LEAVE_ON">Leave-on</option>
              <option value="RINSE_OFF">Rinse-off</option>
              <option value="LIP">Lip product</option>
              <option value="EYE">Eye area</option>
              <option value="BABY">Baby care</option>
            </select>
          ) : null}
        </div>

        <EditableTextReview
          value={editedText}
          onChange={setEditedText}
          lowConfidenceTokens={lowConfTokens}
        />

        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Optional: product details
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              placeholder="Barcode (8–14 digits)"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              aria-label="Product barcode"
            />
            <Input
              placeholder="Product name"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              aria-label="Product name"
            />
            <Input
              placeholder="Brand name"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              aria-label="Brand name"
            />
          </div>
        </div>

        {productType === 'FOOD' ? (
          <div className="space-y-2 border-t border-line pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Optional: confirmed nutrition per 100 g/ml (leave blank if unavailable — never guessed)
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Input type="number" step="0.1" placeholder="kcal" value={energyKcal} onChange={(e) => setEnergyKcal(e.target.value)} aria-label="Energy kcal per 100g" />
              <Input type="number" step="0.1" placeholder="Sugars (g)" value={sugars} onChange={(e) => setSugars(e.target.value)} aria-label="Sugars grams" />
              <Input type="number" step="0.1" placeholder="Sat. fat (g)" value={saturatedFat} onChange={(e) => setSaturatedFat(e.target.value)} aria-label="Saturated fat grams" />
              <Input type="number" step="0.01" placeholder="Salt (g)" value={salt} onChange={(e) => setSalt(e.target.value)} aria-label="Salt grams" />
              <Input type="number" step="0.1" placeholder="Protein (g)" value={protein} onChange={(e) => setProtein(e.target.value)} aria-label="Protein grams" />
              <Input type="number" step="0.1" placeholder="Fibre (g)" value={fibre} onChange={(e) => setFibre(e.target.value)} aria-label="Fibre grams" />
            </div>
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-ink-muted">
              <input
                type="checkbox"
                checked={organicConfirmed}
                onChange={(e) => setOrganicConfirmed(e.target.checked)}
                className="rounded border-line text-forest-700"
              />
              Verified organic certification visible on label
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

      {/* Score & Breakdown */}
      {analysis ? (
        <div className="space-y-5">
          <Card className="p-6">
            <div className="grid items-center gap-6 md:grid-cols-[auto_1fr]">
              <div className="flex flex-col items-center gap-2">
                <ScoreRing score={analysis.totalScore} rating={analysis.rating} />
                <RatingBadge rating={analysis.rating} />
              </div>
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
                    Rule set: {analysis.ruleSetVersion}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-ink">{analysis.explanation}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="caution">Source: User-uploaded photo</Badge>
                  <Badge tone="neutral">Unverified</Badge>
                  {scan.metadata?.productId ? (
                    <Link
                      to={`/app/products/${scan.metadata.productId}/analysis?lookup=user_photo`}
                      className="inline-flex items-center text-xs font-semibold text-forest-700 hover:underline"
                    >
                      Open saved product record →
                    </Link>
                  ) : null}
                </div>
                <CompletenessMeter completeness={analysis.completeness} />
                <div className="flex flex-wrap gap-2">
                  {analysis.subScores.map((s) => (
                    <Badge key={s.key} tone={s.available ? 'mint' : 'neutral'}>
                      {s.label}: {s.rawScore !== null ? `${s.rawScore}/100` : 'Excluded'} ({Math.round(s.effectiveWeight * 100)}%)
                    </Badge>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowCalc((v) => !v)}
                  className="text-xs font-semibold text-forest-700 hover:underline"
                >
                  {showCalc ? 'Hide' : 'Show'} “How this score was calculated”
                </button>
                {showCalc ? (
                  <ul className="space-y-1 rounded-xl border border-line bg-canvas p-3 text-xs text-ink-muted">
                    {analysis.calculationSteps.map((step, i) => (
                      <li key={i}>• {step}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
            <DisclaimerBanner className="mt-5" />
          </Card>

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

          <div className="grid gap-4 md:grid-cols-2">
            <FactorList title="Positive factors" items={analysis.positives} variant="positive" />
            <FactorList title="Areas of concern" items={analysis.concerns} variant="concern" />
          </div>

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
              <h2 className="font-display text-2xl font-semibold text-forest-900">
                Ingredients ({cards.length})
              </h2>
            </div>
            <Tabs
              tabs={[
                { id: 'all', label: 'All', count: cards.length },
                { id: 'concerns', label: 'Concerns' },
                { id: 'allergens', label: 'Allergens' },
                { id: 'additives', label: 'Additives' },
                {
                  id: 'unrecognized',
                  label: 'Unrecognized',
                  count: cards.filter((c) => c.status === 'UNRECOGNIZED').length,
                },
              ]}
              active={filter}
              onChange={(id) => setFilter(id as typeof filter)}
            />
            <div className="space-y-3">
              {filteredCards.map((item) => (
                <IngredientCard key={`${item.position}-${item.rawText}`} item={item} />
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
