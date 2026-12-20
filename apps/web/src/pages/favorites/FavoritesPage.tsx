import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api, ApiError } from '../../lib/api.js';
import { ProductCard } from '../../components/domain/ScannerAndProduct.js';
import { Button, EmptyState, ErrorState, Skeleton } from '../../components/ui/index.js';

export function FavoritesPage() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['favorites'],
    queryFn: () =>
      api.get<{
        items: Array<{
          id: string;
          productId: string;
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
      }>('/favorites'),
  });

  const [actionError, setActionError] = useState<string | null>(null);
  const remove = async (productId: string) => {
    setActionError(null);
    try {
      await api.delete(`/favorites/${productId}`);
      void qc.invalidateQueries({ queryKey: ['favorites'] });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not remove favorite.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Favorites</h1>
        <p className="mt-1 text-sm text-ink-muted">Quick access to products you want to keep track of.</p>
      </div>

      {actionError ? <ErrorState message={actionError} onRetry={() => setActionError(null)} /> : null}

      {query.isLoading ? (
        <Skeleton className="h-48" />
      ) : query.isError ? (
        <ErrorState message="Could not load favorites." onRetry={() => query.refetch()} />
      ) : (query.data?.items?.length ?? 0) === 0 ? (
        <EmptyState
          title="No favorites yet"
          description="Save products from any analysis page to revisit them quickly."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {query.data?.items.map((fav) => (
            <ProductCard
              key={fav.id}
              product={fav.product}
              score={fav.product.analysisResults?.[0]?.totalScore}
              rating={fav.product.analysisResults?.[0]?.rating}
              action={
                <Button variant="ghost" size="sm" onClick={() => remove(fav.productId)}>
                  <Trash2 className="h-4 w-4 text-ink-muted" /> Remove
                </Button>
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
