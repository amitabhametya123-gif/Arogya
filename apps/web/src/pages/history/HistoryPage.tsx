import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../lib/api.js';
import { formatDate } from '../../lib/formatters.js';
import { RatingBadge } from '../../components/domain/ScorePrimitives.js';
import { Button, Card, EmptyState, ErrorState, Skeleton, Tabs } from '../../components/ui/index.js';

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
          metadata?: { brandName?: string | null; productName?: string | null } | null;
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
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Scan History</h1>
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
        <Card className="divide-y divide-line overflow-hidden p-0">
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
              <div key={scan.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-subtle/50">
                <Link to={dest} className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {latest?.product?.name ??
                      ([scan.metadata?.brandName, scan.metadata?.productName].filter(Boolean).join(' ').trim() ||
                        (scan.kind === 'PRODUCT' ? 'Product Photo Scan' : 'Ingredients Label Scan'))}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
                    <span>{scan.kind === 'PRODUCT' ? 'Product' : 'Ingredients'}</span>
                    <span>· {scan.status.replace('_', ' ')}</span>
                    <span>· {formatDate(scan.createdAt)}</span>
                  </div>
                </Link>
                <div className="flex items-center gap-3">
                  {latest ? <RatingBadge rating={latest.rating} size="sm" /> : null}
                  {latest?.totalScore != null ? (
                    <span className="w-8 text-right tabular-nums text-sm font-semibold text-ink">
                      {Math.round(latest.totalScore)}
                    </span>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label="Delete scan"
                    onClick={() => handleDelete(scan.id)}
                  >
                    <Trash2 className="h-4 w-4 text-ink-muted hover:text-danger" />
                  </Button>
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
