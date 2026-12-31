import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import {
  ComparisonTable,
  type ComparisonProduct,
} from '../../components/domain/ScannerAndProduct.js';
import { DisclaimerBanner } from '../../components/domain/ScorePrimitives.js';
import {
  ArogyaLoader,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
} from '../../components/ui/index.js';

interface SearchProduct {
  id: string;
  name: string;
  category: string;
  brand?: { name: string } | null;
  type?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialIds = (searchParams.get('ids') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => UUID_RE.test(s))
    .slice(0, 4);

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Array<{ id: string; name: string }>>(() =>
    initialIds.map((id) => ({ id, name: 'Selected product' }))
  );

  // Sync selected IDs back to URL so refresh/sharing preserves the comparison
  useEffect(() => {
    const nextIds = selected.map((s) => s.id).join(',');
    const currentIds = searchParams.get('ids') ?? '';
    if (nextIds !== currentIds) {
      const next = new URLSearchParams(searchParams);
      if (nextIds) next.set('ids', nextIds);
      else next.delete('ids');
      setSearchParams(next, { replace: true });
    }
  }, [selected, searchParams, setSearchParams]);

  // Hydrate real product name when loaded via ?ids=...
  useEffect(() => {
    const placeholder = selected.find((s) => s.name === 'Selected product');
    if (!placeholder) return;
    let active = true;
    api
      .get<{ id: string; name: string }>(`/products/${placeholder.id}`)
      .then((p) => {
        if (!active) return;
        setSelected((prev) =>
          prev.map((item) => (item.id === p.id ? { id: p.id, name: p.name } : item))
        );
      })
      .catch(() => {
        if (!active) return;
        setSelected((prev) => prev.filter((item) => item.id !== placeholder.id));
      });
    return () => {
      active = false;
    };
  }, [selected]);

  const searchQuery = useQuery({
    queryKey: ['compare-search', query.trim()],
    enabled: query.trim().length >= 2,
    queryFn: () =>
      api.get<{ items: SearchProduct[] }>(
        `/products/search?q=${encodeURIComponent(query.trim())}&pageSize=8`
      ),
  });

  const favoritesQuery = useQuery({
    queryKey: ['favorites'],
    queryFn: () => api.get<{ items: Array<{ id: string; product: SearchProduct }> }>('/favorites'),
  });

  const suggestionsQuery = useQuery({
    queryKey: ['compare-suggestions'],
    queryFn: () =>
      api.get<{ items: SearchProduct[] }>(
        '/products/search?includeExternal=false&page=1&pageSize=8'
      ),
  });

  const selectedIds = selected.map((s) => s.id);
  const compareQuery = useQuery({
    queryKey: ['compare', selectedIds.join(',')],
    enabled: selectedIds.length >= 2,
    queryFn: () =>
      api.post<{ items: ComparisonProduct[] }>('/products/compare', {
        productIds: selectedIds,
      }),
  });

  const addProduct = (p: { id: string; name: string }) => {
    if (selected.some((s) => s.id === p.id) || selected.length >= 4) return;
    setSelected((prev) => [...prev, { id: p.id, name: p.name }]);
    setQuery('');
  };

  const removeProduct = (id: string) => {
    setSelected((prev) => prev.filter((x) => x.id !== id));
  };

  // Build quick-add pool (favorites first, then recent DB products, excluding already selected)
  const seenQuick = new Set<string>(selectedIds);
  const quickPickItems: SearchProduct[] = [];
  for (const fav of favoritesQuery.data?.items ?? []) {
    if (!seenQuick.has(fav.product.id)) {
      seenQuick.add(fav.product.id);
      quickPickItems.push(fav.product);
    }
  }
  for (const p of suggestionsQuery.data?.items ?? []) {
    if (!seenQuick.has(p.id) && quickPickItems.length < 8) {
      seenQuick.add(p.id);
      quickPickItems.push(p);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold text-forest-900">Compare Products</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Select 2 to 4 products by name, brand, or barcode to compare scores, additives, and nutrition side by side.
          </p>
        </div>
        {selected.length > 0 ? (
          <Button variant="outline" size="sm" onClick={() => setSelected([])}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Clear all
          </Button>
        ) : null}
      </div>

      <Card className="space-y-4 p-5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-ink-subtle"
            aria-hidden="true"
          />
          <Input
            type="search"
            placeholder={
              selected.length >= 4
                ? 'Maximum 4 products selected'
                : 'Search product name, brand, or barcode to add…'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={selected.length >= 4}
            className="pl-10"
            aria-label="Search products to compare"
          />
        </div>

        {/* Search results */}
        {query.trim().length >= 2 ? (
          searchQuery.isLoading ? (
            <p className="text-xs text-ink-muted">Searching products…</p>
          ) : searchQuery.isError ? (
            <p className="text-xs text-danger">Search failed. Please try again.</p>
          ) : (searchQuery.data?.items?.length ?? 0) === 0 ? (
            <p className="text-xs text-ink-muted">
              No matching products found for &ldquo;{query.trim()}&rdquo;. Try another name or barcode.
            </p>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line bg-canvas/50 px-3">
              {searchQuery.data!.items.map((p) => {
                const alreadyAdded = selectedIds.includes(p.id);
                return (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{p.name}</p>
                      <p className="truncate text-xs text-ink-muted">
                        {p.brand?.name ? `${p.brand.name} · ` : ''}
                        {p.category}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={alreadyAdded ? 'secondary' : 'outline'}
                      disabled={alreadyAdded || selected.length >= 4}
                      onClick={() => addProduct(p)}
                      className="shrink-0"
                    >
                      {alreadyAdded ? 'Added' : (
                        <>
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add
                        </>
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          )
        ) : null}

        {/* Selected pills */}
        {selected.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium text-ink-muted">
              Selected ({selected.length}/4):
            </span>
            {selected.map((s) => (
              <Badge key={s.id} tone="mint" className="pr-1.5">
                {s.name}
                <button
                  type="button"
                  aria-label={`Remove ${s.name}`}
                  onClick={() => removeProduct(s.id)}
                  className="ml-1 rounded-full p-0.5 hover:bg-black/10"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        ) : null}

        {/* Quick pick suggestions when search is empty and fewer than 4 selected */}
        {query.trim().length < 2 && selected.length < 4 && quickPickItems.length > 0 ? (
          <div className="space-y-2 border-t border-line pt-3">
            <p className="text-xs font-medium text-ink-muted">Quick add</p>
            <div className="flex flex-wrap gap-2">
              {quickPickItems.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addProduct(p)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1 text-xs font-medium text-ink transition-colors hover:border-forest-700 hover:bg-mint-50"
                >
                  <Plus className="h-3 w-3 text-forest-700" aria-hidden="true" />
                  <span className="max-w-[200px] truncate">{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </Card>

      {selected.length < 2 ? (
        <EmptyState
          title={selected.length === 1 ? 'Add 1 more product to compare' : 'Add at least 2 products'}
          description="Use the search bar above or tap any Quick add pill to generate a side-by-side comparison."
        />
      ) : compareQuery.isLoading ? (
        <ArogyaLoader label="Comparing products…" />
      ) : compareQuery.isError ? (
        <ErrorState
          message="Could not compare the selected products. Please try again."
          onRetry={() => compareQuery.refetch()}
        />
      ) : compareQuery.data?.items && compareQuery.data.items.length >= 2 ? (
        <>
          <ComparisonTable products={compareQuery.data.items} onRemove={removeProduct} />
          <DisclaimerBanner />
        </>
      ) : null}
    </div>
  );
}
