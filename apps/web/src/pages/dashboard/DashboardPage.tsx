import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Camera, Heart, ScanText, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { formatDate } from '../../lib/formatters.js';
import { RatingBadge } from '../../components/domain/ScorePrimitives.js';
import { ProductCard } from '../../components/domain/ScannerAndProduct.js';
import { Card, EmptyState, Input, Skeleton } from '../../components/ui/index.js';

interface ScanRow {
  id: string;
  kind: 'PRODUCT' | 'INGREDIENTS';
  status: string;
  createdAt: string;
  analysisResults?: Array<{
    totalScore: number | null;
    rating: string;
    product?: { id: string; name: string; type: string; category: string } | null;
  }>;
}

interface FavoriteRow {
  id: string;
  product: {
    id: string;
    name: string;
    type: string;
    category: string;
    brand?: { name: string } | null;
    images?: Array<{ storageKey: string }>;
    analysisResults?: Array<{ totalScore: number | null; rating: string }>;
  };
}

export function DashboardPage() {
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');

  const scansQuery = useQuery({
    queryKey: ['scans', 'recent'],
    queryFn: () => api.get<{ items: ScanRow[] }>('/scans?page=1&pageSize=5'),
  });

  const favoritesQuery = useQuery({
    queryKey: ['favorites'],
    queryFn: () => api.get<{ items: FavoriteRow[] }>('/favorites'),
  });

  const searchQuery = useQuery({
    queryKey: ['products', 'search', searchTerm],
    enabled: searchTerm.trim().length >= 2,
    queryFn: () =>
      api.get<{ items: FavoriteRow['product'][] }>(
        `/products/search?q=${encodeURIComponent(searchTerm.trim())}&page=1&pageSize=6`
      ),
  });

  const scoredValues = (scansQuery.data?.items ?? [])
    .map((s) => s.analysisResults?.[0]?.totalScore)
    .filter((v): v is number => typeof v === 'number');
  const avgScore =
    scoredValues.length > 0
      ? Math.round(scoredValues.reduce((a, b) => a + b, 0) / scoredValues.length)
      : null;

  return (
    <div className="space-y-8">
      {/* Two large scan tiles remain the dominant actions at the top */}
      <section className="grid gap-4 sm:grid-cols-2" aria-label="Primary scan actions">
        <Link
          to="/app/scan/product"
          className="group flex flex-col justify-between rounded-tile bg-forest-700 p-6 text-white shadow-elevated transition-transform hover:-translate-y-0.5 hover:bg-forest-900"
        >
          <div className="flex items-start justify-between gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </span>
            <ArrowRight className="h-5 w-5 text-mint-300 transition-transform group-hover:translate-x-1" />
          </div>
          <div className="mt-5">
            <h2 className="font-display text-2xl font-semibold">Scan Product Photo</h2>
            <p className="mt-1 text-sm text-white/85">
              Identify packaged food or cosmetics from front-of-pack photos.
            </p>
          </div>
        </Link>

        <Link
          to="/app/scan/ingredients"
          className="group flex flex-col justify-between rounded-tile border border-forest-700/25 bg-surface p-6 text-forest-900 shadow-elevated transition-transform hover:-translate-y-0.5 hover:border-forest-700"
        >
          <div className="flex items-start justify-between gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-mint-50 text-forest-700">
              <ScanText className="h-6 w-6" aria-hidden="true" />
            </span>
            <ArrowRight className="h-5 w-5 text-forest-700 transition-transform group-hover:translate-x-1" />
          </div>
          <div className="mt-5">
            <h2 className="font-display text-2xl font-semibold">Scan Ingredients Photo</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Analyze an ingredient list and nutrition panel directly from any label.
            </p>
          </div>
        </Link>
      </section>

      {/* Greeting & Search */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-forest-900">
            Hello, {user?.name?.split(' ')[0] ?? 'there'}
          </h1>
          <p className="text-sm text-ink-muted">
            {avgScore !== null
              ? `Recent scan average: ${avgScore}/100 across ${scoredValues.length} scored items.`
              : 'Search verified databases or start your first photo scan above.'}
          </p>
        </div>
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-subtle" />
          <Input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search products or barcode…"
            className="pl-9"
            aria-label="Search products"
          />
        </div>
      </section>

      {/* Search results when active */}
      {searchTerm.trim().length >= 2 ? (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-ink">Search results</h2>
          {searchQuery.isLoading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          ) : (searchQuery.data?.items?.length ?? 0) === 0 ? (
            <EmptyState
              title="No matching products found"
              description="Try a shorter keyword, enter a barcode, or scan the ingredient label directly."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {searchQuery.data?.items.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* Recent Scans */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold text-forest-900">Recent Scans</h2>
          <Link to="/app/history" className="text-xs font-medium text-forest-700 hover:underline">
            View all →
          </Link>
        </div>
        {scansQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : (scansQuery.data?.items?.length ?? 0) === 0 ? (
          <EmptyState
            title="No scans yet"
            description="Your scanned product and ingredient analyses will appear here with scores and nutrition chips."
          />
        ) : (
          <div className="space-y-2.5">
            {scansQuery.data?.items.map((scan) => {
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
                <Link key={scan.id} to={dest}>
                  <Card className="flex items-center justify-between gap-4 p-4 hover:shadow-elevated">
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {latest?.product?.name ??
                          (scan.kind === 'PRODUCT' ? 'Product Photo Scan' : 'Ingredients Label Scan')}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {scan.kind} · {scan.status} · {formatDate(scan.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {latest ? (
                        <>
                          <RatingBadge rating={latest.rating} size="sm" />
                          {latest.totalScore !== null ? (
                            <span className="text-sm font-semibold text-ink">
                              {Math.round(latest.totalScore)}
                            </span>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Favorites Preview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-forest-900">
            <Heart className="h-5 w-5 text-forest-700" aria-hidden="true" />
            Favorites
          </h2>
          <Link to="/app/favorites" className="text-xs font-medium text-forest-700 hover:underline">
            Manage →
          </Link>
        </div>
        {(favoritesQuery.data?.items?.length ?? 0) === 0 ? (
          <p className="text-sm text-ink-muted">No favorite products saved yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {favoritesQuery.data?.items.slice(0, 4).map((fav) => (
              <ProductCard
                key={fav.id}
                product={fav.product}
                score={fav.product.analysisResults?.[0]?.totalScore}
                rating={fav.product.analysisResults?.[0]?.rating}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
