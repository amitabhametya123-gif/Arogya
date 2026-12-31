import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ExternalLink, GitCompareArrows, Heart } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../lib/api.js';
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
import { ProductCard } from '../../components/domain/ScannerAndProduct.js';
import { Badge, Button, Card, ErrorState, Skeleton, Tabs } from '../../components/ui/index.js';

interface DataSourceInfo {
  key: 'openfoodfacts' | 'openbeautyfacts' | 'user_photo' | 'admin';
  label: string;
  verified: boolean;
  lookupOrigin: 'database' | 'openfoodfacts' | 'openbeautyfacts' | 'user_photo';
  url: string | null;
  license: string;
}

interface AnalysisPayload {
  dataSourceInfo?: DataSourceInfo;
  product: {
    id: string;
    name: string;
    type: 'FOOD' | 'COSMETIC';
    category: string;
    quantity?: string | null;
    barcode?: string | null;
    source: string;
    verified?: boolean;
    sourceUrl?: string | null;
    createdAt?: string;
    updatedAt?: string;
    dataSourceInfo?: DataSourceInfo;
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
  const [searchParams] = useSearchParams();
  const scanId = searchParams.get('scanId');
  const lookupParam = searchParams.get('lookup');
  const qc = useQueryClient();
  const [tab, setTab] = useState<'nutrition' | 'ingredients' | 'allergens'>('nutrition');
  const [showCalc, setShowCalc] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [favError, setFavError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['product-analysis', id, lookupParam],
    queryFn: () =>
      api.get<AnalysisPayload>(
        `/products/${id}/analysis${lookupParam ? `?lookup=${encodeURIComponent(lookupParam)}` : ''}`
      ),
  });

  const alternativesQuery = useQuery({
    queryKey: ['product-alternatives', id],
    enabled: Boolean(id && query.data?.analysis.totalScore !== null),
    queryFn: () =>
      api.get<{
        items: Array<{
          productId: string;
          scoreDelta: number;
          reasons: string[];
          product: {
            id: string;
            name: string;
            type: string;
            category: string;
            quantity?: string | null;
            brand?: { name: string } | null;
            images?: Array<{ storageKey: string }>;
            analysisResults?: Array<{ totalScore: number | null; rating: string }>;
          };
        }>;
      }>(`/products/${id}/alternatives`),
  });

  const favoritesQuery = useQuery({
    queryKey: ['favorites'],
    queryFn: () => api.get<{ items: Array<{ productId: string }> }>('/favorites'),
  });

  const isFavorited = Boolean(
    id && favoritesQuery.data?.items?.some((f) => f.productId === id)
  );

  const toggleFavorite = async () => {
    if (!id || favBusy) return;
    setFavBusy(true);
    setFavError(null);
    try {
      if (isFavorited) {
        await api.delete(`/favorites/${id}`);
      } else {
        await api.post('/favorites', { productId: id });
      }
      await qc.invalidateQueries({ queryKey: ['favorites'] });
    } catch {
      setFavError('Could not update favorite. Please try again.');
    } finally {
      setFavBusy(false);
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
  const sourceInfo = query.data.dataSourceInfo ?? product.dataSourceInfo;
  const sourceLabel =
    sourceInfo?.label ??
    (product.source === 'OFF'
      ? 'Open Food Facts'
      : product.source === 'OBF'
      ? 'Open Beauty Facts'
      : product.source === 'USER'
      ? 'User-uploaded photo'
      : 'AROGYA Admin');
  const sourceKey =
    sourceInfo?.key ??
    (product.source === 'OFF'
      ? 'openfoodfacts'
      : product.source === 'OBF'
      ? 'openbeautyfacts'
      : product.source === 'USER'
      ? 'user_photo'
      : 'admin');
  const isVerified = sourceInfo?.verified ?? Boolean(product.verified);
  const nut = product.nutrition[0];
  const imgUrl = product.images?.[0]?.storageKey?.startsWith('http')
    ? product.images[0].storageKey
    : null;

  const subScoreChartData = analysis.subScores
    .filter((s) => s.rawScore !== null)
    .map((s) => ({ name: s.label, score: s.rawScore ?? 0 }));

  return (
    <div className="space-y-6">
      {scanId ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-mint-300 bg-mint-50 px-4 py-2.5 text-xs text-forest-900">
          <span>Showing the best match based on pack text &amp; verified ingredient/nutrition data.</span>
          <Link to={`/app/scan/${scanId}/match?choose=1`} className="font-semibold underline hover:text-forest-700">
            Wrong product? Switch match →
          </Link>
        </div>
      ) : null}

      {/* Header & Score Ring */}
      <Card className="p-4 sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-start gap-3 sm:gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-line bg-canvas text-xs font-medium text-ink-subtle sm:h-20 sm:w-20">
              {imgUrl ? (
                <img src={imgUrl} alt={product.name} className="h-full w-full object-cover" />
              ) : (
                product.type
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-ink-muted">
                {product.brand?.name ?? product.category}
                {product.quantity ? ` · ${product.quantity}` : ''}
              </p>
              <h1 className="break-words font-display text-xl font-semibold text-forest-900 sm:text-3xl">
                {product.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <RatingBadge rating={analysis.rating} />
                <Badge tone="neutral">{product.type}</Badge>
                <Badge tone={sourceKey === 'user_photo' ? 'caution' : 'mint'}>
                  Source: {sourceLabel}
                </Badge>
                <Badge tone={isVerified ? 'mint' : 'neutral'}>
                  {isVerified ? 'Verified' : 'Unverified'}
                </Badge>
                <Badge tone="neutral">Rule: {analysis.ruleSetVersion}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={isFavorited ? 'primary' : 'outline'}
                  disabled={favBusy}
                  aria-pressed={isFavorited}
                  onClick={toggleFavorite}
                >
                  <Heart
                    className={`h-3.5 w-3.5 ${isFavorited ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                  {favBusy ? 'Saving…' : isFavorited ? 'Saved in favorites' : 'Save favorite'}
                </Button>
                <Link to={`/app/compare?ids=${product.id}`}>
                  <Button size="sm" variant="outline">
                    <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" /> Compare
                  </Button>
                </Link>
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
              {favError ? <p className="mt-1 text-xs text-danger">{favError}</p> : null}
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
              className="text-xs font-semibold text-forest-700 hover:underline"
            >
              {showCalc ? 'Hide' : 'Show'} “How this score was calculated”
            </button>
            {showCalc ? (
              <ul className="space-y-1 rounded-xl border border-line bg-canvas p-3 text-xs text-ink-muted">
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
                  <Bar dataKey="score" fill="var(--arogya-mint-500)" radius={[0, 8, 8, 0]} />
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
          { id: 'nutrition', label: 'Nutrition' },
          { id: 'ingredients', label: 'Ingredients', count: product.ingredients.length },
          { id: 'allergens', label: 'Allergens', count: analysis.allergenNotices.length },
        ]}
        active={tab}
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

      {/* Inline Better Alternatives */}
      {alternativesQuery.data && alternativesQuery.data.items.length > 0 ? (
        <section className="space-y-3" aria-label="Better alternatives">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-semibold text-forest-900">
              Better Alternatives
            </h2>
            <Link
              to={`/app/products/${product.id}/alternatives`}
              className="text-xs font-medium text-forest-700 hover:underline"
            >
              View all →
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {alternativesQuery.data.items.slice(0, 4).map((alt) => (
              <ProductCard
                key={alt.productId}
                product={alt.product}
                score={alt.product.analysisResults?.[0]?.totalScore}
                rating={alt.product.analysisResults?.[0]?.rating}
                subtitle={`+${alt.scoreDelta} pts · ${alt.reasons.join(' · ')}`}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Attribution */}
      <Card className="flex flex-wrap items-center justify-between gap-2 p-4 text-xs text-ink-muted">
        <div className="space-y-0.5">
          <p>
            <strong>Source:</strong> {sourceLabel} · {isVerified ? 'Verified' : 'Unverified'}
            {product.barcode ? (
              <>
                {' '}· <strong>Barcode:</strong> <span className="font-mono">{product.barcode}</span>
              </>
            ) : null}
          </p>
          {product.updatedAt ? (
            <p className="text-[11px] text-ink-subtle">
              Last updated: {new Date(product.updatedAt).toLocaleDateString()}
            </p>
          ) : null}
        </div>
        {product.sourceUrl ? (
          <a
            href={product.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-forest-700 hover:underline"
          >
            View original record <ExternalLink className="h-3 w-3" />
          </a>
        ) : null}
      </Card>
    </div>
  );
}
