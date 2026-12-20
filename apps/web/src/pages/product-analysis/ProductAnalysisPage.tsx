import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, ExternalLink, Heart } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, ApiError } from '../../lib/api.js';
import { pickPer100Nutrition, safeExternalUrl } from '../../lib/formatters.js';
import {
  FactorList,
  IngredientCard,
  MacroDonut,
  NutrientBar,
  type DisplayFactor,
} from '../../components/domain/AnalysisComponents.js';
import {
  CompletenessMeter,
  DisclaimerBanner,
  RatingBadge,
  ScoreRing,
} from '../../components/domain/ScorePrimitives.js';
import { Badge, Button, Card, ErrorState, Skeleton, Tabs } from '../../components/ui/index.js';

interface AnalysisPayload {
  product: {
    id: string;
    name: string;
    type: 'FOOD' | 'COSMETIC';
    category: string;
    quantity?: string | null;
    source: string;
    sourceUrl?: string | null;
    brand?: { name: string } | null;
    images?: Array<{ storageKey: string; license?: string | null }>;
    nutrition: Array<{
      basis: string;
      energyKcal?: number | null;
      fat?: number | null;
      saturatedFat?: number | null;
      carbs?: number | null;
      sugars?: number | null;
      protein?: number | null;
      fibre?: number | null;
      salt?: number | null;
      sodium?: number | null;
      provenance?: Record<string, string>;
    }>;
    ingredients: Array<{
      id: string;
      position: number;
      rawText: string;
      percentage?: number | null;
      status: string;
      ingredient?: {
        canonicalName: string;
        inciName?: string | null;
        eNumber?: string | null;
        insNumber?: string | null;
        functions: string[];
        allergenTags: string[];
        description?: string | null;
        additive?: { riskLevel: string; evidenceGrade: string } | null;
        cosmeticInfo?: {
          hazardClass: string;
          evidenceGrade: string;
          isFragranceAllergen: boolean;
          contestedNote?: string | null;
        } | null;
        references: Array<{
          claim: string;
          reference: { id: string; title: string; organization: string; url: string; year: number };
        }>;
      } | null;
    }>;
  };
  analysis: {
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
  };
}

export function ProductAnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'nutrition' | 'ingredients' | 'allergens'>('nutrition');
  const [showCalc, setShowCalc] = useState(false);
  const [favSaved, setFavSaved] = useState(false);
  const [favError, setFavError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const query = useQuery({
    queryKey: ['product-analysis', id],
    queryFn: () => api.get<AnalysisPayload>(`/products/${id}/analysis`),
  });

  useEffect(() => {
    setImgFailed(false);
    setFavSaved(false);
    setFavError(null);
    if (query.data?.product.type === 'COSMETIC') {
      setTab('ingredients');
    } else if (query.data?.product.type === 'FOOD') {
      setTab('nutrition');
    }
  }, [id, query.data?.product.type]);

  const addFavorite = async () => {
    if (!id) return;
    setFavError(null);
    try {
      await api.post('/favorites', { productId: id });
      setFavSaved(true);
      void qc.invalidateQueries({ queryKey: ['favorites'] });
    } catch (err) {
      setFavError(err instanceof ApiError ? err.message : 'Could not save favorite.');
    }
  };

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return <ErrorState message="Could not load product analysis." onRetry={() => query.refetch()} />;
  }

  const { product, analysis } = query.data;
  const nut = pickPer100Nutrition(product.nutrition);
  const imgUrl = !imgFailed ? safeExternalUrl(product.images?.[0]?.storageKey) : null;
  const safeSourceUrl = safeExternalUrl(product.sourceUrl);

  const subScoreChartData = analysis.subScores
    .filter((s) => s.rawScore !== null)
    .map((s) => ({ name: s.label, score: s.rawScore ?? 0 }));

  return (
    <div className="space-y-6">
      {/* Header & Score Ring */}
      <Card className="p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-subtle text-xs font-medium text-ink-subtle">
              {imgUrl ? (
                <img
                  src={imgUrl}
                  alt={product.name}
                  className="h-full w-full object-cover"
                  onError={() => setImgFailed(true)}
                />
              ) : (
                product.type
              )}
            </div>
            <div>
              <p className="text-xs font-medium text-ink-muted">
                {product.brand?.name ?? product.category}
                {product.quantity ? ` · ${product.quantity}` : ''}
              </p>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                {product.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <RatingBadge rating={analysis.rating} />
                <Badge tone="neutral">{product.type}</Badge>
                <Badge tone="neutral">Rule: {analysis.ruleSetVersion}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={addFavorite}>
                  {favSaved ? <Check className="h-3.5 w-3.5 text-accent" /> : <Heart className="h-3.5 w-3.5" />}
                  {favSaved ? 'Saved' : 'Save favorite'}
                </Button>
                <Link to={`/app/products/${product.id}/alternatives`}>
                  <Button size="sm" variant="secondary">
                    Better alternatives <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                {product.type === 'FOOD' ? (
                  <Link to={`/app/products/${product.id}/nutrition`}>
                    <Button size="sm" variant="ghost">
                      Full nutrition →
                    </Button>
                  </Link>
                ) : null}
              </div>
              {favError ? <p className="mt-2 text-xs text-danger">{favError}</p> : null}
            </div>
          </div>

          <div className="flex flex-col items-center">
            <ScoreRing score={analysis.totalScore} rating={analysis.rating} size={136} />
          </div>
        </div>

        <div className="mt-5 grid gap-4 border-t border-line pt-5 md:grid-cols-2">
          <div className="space-y-3">
            <CompletenessMeter completeness={analysis.completeness} />
            <p className="text-sm text-ink-muted">{analysis.explanation}</p>
            <button
              type="button"
              onClick={() => setShowCalc((v) => !v)}
              className="text-xs font-semibold text-accent hover:underline"
            >
              {showCalc ? 'Hide' : 'Show'} “How this score was calculated”
            </button>
            {showCalc ? (
              <ul className="space-y-1 rounded-lg border border-line bg-subtle/60 p-3 text-xs text-ink-muted">
                {analysis.calculationSteps.map((s, i) => (
                  <li key={i}>• {s}</li>
                ))}
              </ul>
            ) : null}
          </div>

          {subScoreChartData.length > 0 ? (
            <div className="h-40" role="img" aria-label="Sub-score breakdown bar chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subScoreChartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <XAxis type="number" domain={[0, 100]} hide />
                  <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="score" fill="var(--forest-700)" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : null}
        </div>

        <DisclaimerBanner className="mt-5" />
      </Card>

      {/* Missing info notice (always prominent when score is unavailable) */}
      {analysis.missingInfo.length > 0 ? (
        <Card className="border-caution/70 bg-caution-bg p-4">
          <h2 className="text-sm font-semibold text-caution-ink">
            {analysis.totalScore === null
              ? 'Why no score is shown (Insufficient data)'
              : 'Missing information'}
          </h2>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-caution-ink">
            {analysis.missingInfo.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
          {analysis.totalScore === null ? (
            <p className="mt-2 text-xs text-caution-ink/90">
              AROGYA never guesses missing nutrition or ingredients. Try selecting a more complete match from the scan results, or{' '}
              <Link to="/app/scan/ingredients" className="font-semibold underline">
                scan the ingredient/nutrition label directly
              </Link>
              .
            </p>
          ) : null}
        </Card>
      ) : null}

      {/* Positives & Concerns */}
      <div className="grid gap-4 md:grid-cols-2">
        <FactorList title="Positives" items={analysis.positives} variant="positive" />
        <FactorList title="Concerns" items={analysis.concerns} variant="concern" />
      </div>

      {/* Tabs */}
      <Tabs
        tabs={[
          ...(product.type === 'FOOD' ? [{ id: 'nutrition', label: 'Nutrition' }] : []),
          { id: 'ingredients', label: 'Ingredients', count: product.ingredients.length },
          { id: 'allergens', label: 'Allergens', count: analysis.allergenNotices.length },
        ]}
        active={product.type === 'COSMETIC' && tab === 'nutrition' ? 'ingredients' : tab}
        onChange={(t) => setTab(t as typeof tab)}
      />

      {tab === 'nutrition' ? (
        <Card className="space-y-5 p-6">
          {nut ? (
            <>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle">
                Values {nut.basis === 'PER_100ML' ? 'per 100 ml' : 'per 100 g'}
              </p>
              <MacroDonut carbs={nut.carbs} fat={nut.fat} protein={nut.protein} fibre={nut.fibre} />
              <div className="space-y-3">
                <NutrientBar label="Energy" field="energyKcal" value={nut.energyKcal} unit="kcal" provenance={nut.provenance?.energyKcal} />
                <NutrientBar label="Sugars" field="sugars" value={nut.sugars} provenance={nut.provenance?.sugars} />
                <NutrientBar label="Saturated fat" field="saturatedFat" value={nut.saturatedFat} provenance={nut.provenance?.saturatedFat} />
                <NutrientBar label="Salt" field="salt" value={nut.salt} provenance={nut.provenance?.salt} />
                <NutrientBar label="Fibre" field="fibre" value={nut.fibre} provenance={nut.provenance?.fibre} invertGood />
                <NutrientBar label="Protein" field="protein" value={nut.protein} provenance={nut.provenance?.protein} invertGood />
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-muted">No nutrition table recorded for this product.</p>
          )}
        </Card>
      ) : tab === 'ingredients' ? (
        <div className="space-y-3">
          {product.ingredients.length === 0 ? (
            <Card className="p-6 text-sm text-ink-muted">No ingredient list recorded.</Card>
          ) : (
            product.ingredients.map((pi) => (
              <IngredientCard
                key={pi.id}
                item={{
                  position: pi.position,
                  rawText: pi.rawText,
                  canonicalName: pi.ingredient?.canonicalName ?? null,
                  inciName: pi.ingredient?.inciName ?? null,
                  percentage: pi.percentage,
                  status: pi.status,
                  eNumber: pi.ingredient?.eNumber ?? null,
                  insNumber: pi.ingredient?.insNumber ?? null,
                  functions: pi.ingredient?.functions ?? [],
                  riskLevel:
                    pi.ingredient?.additive?.riskLevel ??
                    pi.ingredient?.cosmeticInfo?.hazardClass ??
                    null,
                  evidenceGrade:
                    pi.ingredient?.additive?.evidenceGrade ??
                    pi.ingredient?.cosmeticInfo?.evidenceGrade ??
                    'NONE',
                  description: pi.ingredient?.description ?? null,
                  isFragranceAllergen: pi.ingredient?.cosmeticInfo?.isFragranceAllergen ?? false,
                  contestedNote: pi.ingredient?.cosmeticInfo?.contestedNote ?? null,
                  references:
                    pi.ingredient?.references.map((r) => ({
                      id: r.reference.id,
                      title: r.reference.title,
                      organization: r.reference.organization,
                      url: r.reference.url,
                      year: r.reference.year,
                      claim: r.claim,
                    })) ?? [],
                }}
              />
            ))
          )}
        </div>
      ) : (
        <Card className="p-5">
          {analysis.allergenNotices.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {analysis.allergenNotices.map((a) => (
                <Badge key={a} tone="caution">
                  {a}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="text-sm text-ink-muted">No allergens matched from recorded ingredient data.</p>
          )}
        </Card>
      )}

      {/* Attribution */}
      <Card className="flex flex-wrap items-center justify-between gap-2 p-4 text-xs text-ink-muted">
        <span>Data sources: {analysis.dataSources.join(', ') || product.source}</span>
        {safeSourceUrl ? (
          <a
            href={safeSourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
          >
            View original record <ExternalLink className="h-3 w-3" />
          </a>
        ) : null}
      </Card>
    </div>
  );
}
