import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { scaleNutritionPerServing } from '@arogya/shared';
import { api } from '../../lib/api.js';
import { pickPer100Nutrition } from '../../lib/formatters.js';
import { MacroDonut, NutrientBar } from '../../components/domain/AnalysisComponents.js';
import { DisclaimerBanner } from '../../components/domain/ScorePrimitives.js';
import { Button, Card, ErrorState, Skeleton, Tabs } from '../../components/ui/index.js';

export function ProductNutritionPage() {
  const { id } = useParams<{ id: string }>();
  const [basis, setBasis] = useState<'per100' | 'serving'>('per100');

  const query = useQuery({
    queryKey: ['product', id],
    queryFn: () =>
      api.get<{
        id: string;
        name: string;
        nutrition: Array<{
          basis: string;
          servingSizeG?: number | null;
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
          provenance?: Record<string, string>;
        }>;
      }>(`/products/${id}`),
  });

  if (query.isLoading) return <Skeleton className="h-72" />;
  if (query.isError || !query.data) {
    return <ErrorState message="Could not load nutrition data." onRetry={() => query.refetch()} />;
  }

  const base = pickPer100Nutrition(query.data.nutrition);
  const serving =
    base && base.servingSizeG
      ? scaleNutritionPerServing(base, base.servingSizeG)
      : null;
  const active = basis === 'serving' && serving ? serving : base;
  const prov = base?.provenance ?? {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to={`/app/products/${id}/analysis`} className="text-xs font-medium text-accent hover:underline">
            ← Back to analysis
          </Link>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Nutrition: {query.data.name}
          </h1>
        </div>
        {serving ? (
          <Tabs
            tabs={[
              { id: 'per100', label: base?.basis === 'PER_100ML' ? 'Per 100 ml' : 'Per 100 g' },
              { id: 'serving', label: `Per serving (${base?.servingSizeG} g)` },
            ]}
            active={basis}
            onChange={(t) => setBasis(t as 'per100' | 'serving')}
          />
        ) : null}
      </div>

      {active ? (
        <Card className="space-y-6 p-6">
          <MacroDonut carbs={active.carbs} fat={active.fat} protein={active.protein} fibre={active.fibre} />
          <div className="space-y-4">
            <NutrientBar label="Energy (kcal)" field="energyKcal" value={active.energyKcal} unit="kcal" provenance={prov.energyKcal} />
            <NutrientBar label="Energy (kJ)" field="energyKj" value={active.energyKj} unit="kJ" provenance={prov.energyKj} />
            <NutrientBar label="Total fat" field="fat" value={active.fat} provenance={prov.fat} />
            <NutrientBar label="Saturated fat" field="saturatedFat" value={active.saturatedFat} provenance={prov.saturatedFat} />
            <NutrientBar label="Carbohydrates" field="carbs" value={active.carbs} provenance={prov.carbs} />
            <NutrientBar label="Total sugars" field="sugars" value={active.sugars} provenance={prov.sugars} />
            <NutrientBar label="Added sugars" field="addedSugars" value={active.addedSugars} provenance={prov.addedSugars} />
            <NutrientBar label="Protein" field="protein" value={active.protein} provenance={prov.protein} invertGood />
            <NutrientBar label="Dietary fibre" field="fibre" value={active.fibre} provenance={prov.fibre} invertGood />
            <NutrientBar label="Salt" field="salt" value={active.salt} provenance={prov.salt} />
            <NutrientBar label="Sodium" field="sodium" value={active.sodium} provenance={prov.sodium} />
          </div>
          <p className="text-xs text-ink-subtle">
            Salt and sodium are converted consistently (salt = sodium × 2.5). Estimated fields are excluded from the score unless opted in.
          </p>
        </Card>
      ) : (
        <Card className="p-6 text-sm text-ink-muted">
          No nutrition panel is recorded for this product.
          <div className="mt-3">
            <Link to="/app/scan/ingredients">
              <Button size="sm" variant="outline">Scan nutrition label</Button>
            </Link>
          </div>
        </Card>
      )}

      <DisclaimerBanner />
    </div>
  );
}
