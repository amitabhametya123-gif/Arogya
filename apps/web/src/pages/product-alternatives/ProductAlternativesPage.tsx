import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { ProductCard } from '../../components/domain/ScannerAndProduct.js';
import { DisclaimerBanner } from '../../components/domain/ScorePrimitives.js';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/index.js';

export function ProductAlternativesPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({
    queryKey: ['product-alternatives', id],
    queryFn: () =>
      api.get<{
        baseProduct: { id: string; name: string; category: string; totalScore: number | null };
        items: Array<{
          productId: string;
          scoreDelta: number;
          comparabilityNote: string;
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

  if (query.isLoading) return <Skeleton className="h-64" />;
  if (query.isError || !query.data) {
    return <ErrorState message="Could not load alternatives." onRetry={() => query.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to={`/app/products/${id}/analysis`} className="text-xs font-medium text-accent hover:underline">
          ← Back to {query.data.baseProduct.name}
        </Link>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Comparable Better Alternatives
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Only genuinely comparable products in <strong>{query.data.baseProduct.category}</strong> with sufficient verified data are shown.
        </p>
      </div>

      {query.data.items.length === 0 ? (
        <EmptyState
          title="No comparable alternatives on file yet"
          description="AROGYA never invents recommendations or mixes unrelated categories. Scan more products in this category to build comparisons."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {query.data.items.map((item) => (
            <ProductCard
              key={item.productId}
              product={item.product}
              score={item.product.analysisResults?.[0]?.totalScore}
              rating={item.product.analysisResults?.[0]?.rating}
              subtitle={`${item.comparabilityNote} · ${item.reasons.join(' · ')}`}
            />
          ))}
        </div>
      )}

      <DisclaimerBanner />
    </div>
  );
}
