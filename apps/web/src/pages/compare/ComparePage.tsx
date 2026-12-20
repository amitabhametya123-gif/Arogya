import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { ComparisonTable } from '../../components/domain/ScannerAndProduct.js';
import { DisclaimerBanner } from '../../components/domain/ScorePrimitives.js';
import { Badge, Button, Card, EmptyState, Input } from '../../components/ui/index.js';

export function ComparePage() {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Array<{ id: string; name: string }>>([]);

  const searchQuery = useQuery({
    queryKey: ['compare-search', query],
    enabled: query.trim().length >= 2,
    queryFn: () =>
      api.get<{ items: Array<{ id: string; name: string; category: string }> }>(
        `/products/search?q=${encodeURIComponent(query.trim())}&pageSize=6`
      ),
  });

  const compareQuery = useQuery({
    queryKey: ['compare', selected.map((s) => s.id).join(',')],
    enabled: selected.length >= 2,
    queryFn: () =>
      api.post<{ items: Parameters<typeof ComparisonTable>[0]['products'] }>(
        '/products/compare',
        { productIds: selected.map((s) => s.id) }
      ),
  });

  const addProduct = (p: { id: string; name: string }) => {
    if (selected.some((s) => s.id === p.id) || selected.length >= 4) return;
    setSelected([...selected, p]);
    setQuery('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Compare Products</h1>
        <p className="mt-1 text-sm text-ink-muted">Select 2 to 4 products to compare scores, completeness, and nutrition side by side.</p>
      </div>

      <Card className="space-y-3 p-5">
        <Input
          placeholder="Search products to add (max 4)…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={selected.length >= 4}
        />
        {searchQuery.data?.items?.length ? (
          <div className="divide-y divide-line">
            {searchQuery.data.items.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-2">
                <div>
                  <p className="text-sm font-medium text-ink">{p.name}</p>
                  <p className="text-xs text-ink-muted">{p.category}</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => addProduct(p)}>
                  Add
                </Button>
              </div>
            ))}
          </div>
        ) : null}

        {selected.length > 0 ? (
          <div className="flex flex-wrap gap-2 pt-2">
            {selected.map((s) => (
              <Badge key={s.id} tone="mint" className="pr-1.5">
                {s.name}
                <button
                  type="button"
                  aria-label={`Remove ${s.name}`}
                  onClick={() => setSelected(selected.filter((x) => x.id !== s.id))}
                  className="ml-1 rounded-full p-0.5 hover:bg-ink/10"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        ) : null}
      </Card>

      {selected.length < 2 ? (
        <EmptyState
          title="Add at least 2 products"
          description="Search verified products above to generate a side-by-side comparison table."
        />
      ) : compareQuery.data?.items ? (
        <>
          <ComparisonTable products={compareQuery.data.items} />
          <DisclaimerBanner />
        </>
      ) : null}
    </div>
  );
}
