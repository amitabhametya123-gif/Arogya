import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../lib/api.js';
import { formatDate } from '../../lib/formatters.js';
import { RatingBadge } from '../../components/domain/ScorePrimitives.js';
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton, Tabs } from '../../components/ui/index.js';

export function HistoryPage() {
  const qc = useQueryClient();
  const [kindFilter, setKindFilter] = useState<'ALL' | 'PRODUCT' | 'INGREDIENTS'>('ALL');
  const [actionError, setActionError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['scans', 'history', kindFilter],
    queryFn: () =>
      api.get<{
        items: Array<{
          id: string;
          kind: 'PRODUCT' | 'INGREDIENTS';
          status: string;
          createdAt: string;
          analysisResults?: Array<{
            totalScore: number | null;
            rating: string;
            product?: { id: string; name: string } | null;
          }>;
        }>;
        total: number;
      }>(`/scans?page=1&pageSize=30${kindFilter !== 'ALL' ? `&kind=${kindFilter}` : ''}`),
  });

  const handleDelete = async (id: string) => {
    if (!window.confirm('Permanently delete this scan and its uploaded images?')) return;
    setActionError(null);
    try {
      await api.delete(`/scans/${id}`);
      void qc.invalidateQueries({ queryKey: ['scans'] });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to delete scan.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">Scan History</h1>
        <p className="mt-1 text-sm text-ink-muted">Re-open or permanently delete any previous scan and its uploaded images.</p>
      </div>

      <Tabs
        tabs={[
          { id: 'ALL', label: 'All scans' },
          { id: 'PRODUCT', label: 'Product photos' },
          { id: 'INGREDIENTS', label: 'Ingredient labels' },
        ]}
        active={kindFilter}
        onChange={(v) => setKindFilter(v as typeof kindFilter)}
      />

      {actionError ? <ErrorState message={actionError} onRetry={() => setActionError(null)} /> : null}

      {query.isLoading ? (
        <Skeleton className="h-48" />
      ) : query.isError ? (
        <ErrorState message="Failed to load scan history." onRetry={() => query.refetch()} />
      ) : (query.data?.items?.length ?? 0) === 0 ? (
        <EmptyState
          title="No scans recorded"
          description="Start a product or ingredients scan to build your history."
        />
      ) : (
        <div className="space-y-3">
          {query.data?.items.map((scan) => {
            const latest = scan.analysisResults?.[0];
            const dest =
              scan.status === 'NEEDS_REVIEW'
                ? scan.kind === 'PRODUCT'
                  ? `/app/scan/${scan.id}/match`
                  : `/app/scan/${scan.id}/ingredients`
                : latest?.product?.id
                ? `/app/products/${latest.product.id}/analysis`
                : `/app/scan/${scan.id}/ingredients`;

            return (
              <Card key={scan.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                <Link to={dest} className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold text-ink">
                    {latest?.product?.name ??
                      (scan.kind === 'PRODUCT' ? 'Product Photo Scan' : 'Ingredients Label Scan')}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <Badge tone="neutral">{scan.kind}</Badge>
                    <span>{scan.status}</span>
                    <span>· {formatDate(scan.createdAt)}</span>
                  </div>
                </Link>
                <div className="flex items-center gap-3">
                  {latest ? <RatingBadge rating={latest.rating} size="sm" /> : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Delete scan"
                    onClick={() => handleDelete(scan.id)}
                  >
                    <Trash2 className="h-4 w-4 text-ink-muted hover:text-danger" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
