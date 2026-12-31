import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../lib/api.js';
import { CandidateCard } from '../../components/domain/ScannerAndProduct.js';
import { IntegrationNotice } from '../../components/domain/ScorePrimitives.js';
import { Button, Card, EmptyState, ErrorState, Input, Modal, Skeleton, Textarea } from '../../components/ui/index.js';

interface ScanDetail {
  id: string;
  status: string;
  progressStage?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
  metadata?: {
    matchDecision?: string;
    integrationNotices?: string[];
    ocrKeywords?: string[];
    autoMatchedProductId?: string | null;
    barcode?: string | null;
    lookupSource?: 'database' | 'openfoodfacts' | 'openbeautyfacts' | 'user_photo' | 'none';
  };
  candidates: Array<{
    id: string;
    productId: string;
    confidence: number;
    rank: number;
    evidence?: {
      matchedBrandText?: string | null;
      matchedNameText?: string | null;
      matchedPackSize?: string | null;
    };
    product: {
      id: string;
      name: string;
      category: string;
      quantity?: string | null;
      dataCompleteness?: number;
      brand?: { name: string } | null;
      images?: Array<{ storageKey: string }>;
    };
  }>;
}

export function ScanMatchPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const forceChoose = searchParams.get('choose') === '1';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manualQuery, setManualQuery] = useState('');
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [subName, setSubName] = useState('');
  const [subBrand, setSubBrand] = useState('');
  const [subCat, setSubCat] = useState('');
  const [subType, setSubType] = useState<'FOOD' | 'COSMETIC'>('FOOD');
  const [subIngredients, setSubIngredients] = useState('');
  const [subSaved, setSubSaved] = useState(false);

  const scanQuery = useQuery({
    queryKey: ['scan', id],
    queryFn: () => api.get<ScanDetail>(`/scans/${id}`),
    refetchInterval: (q) =>
      q.state.data && ['UPLOADED', 'PROCESSING'].includes(q.state.data.status) ? 1500 : false,
  });

  // Automatically jump straight to the best matched product's score/analysis page
  // unless the user explicitly clicked "Switch match" (?choose=1).
  useEffect(() => {
    const autoId = scanQuery.data?.metadata?.autoMatchedProductId;
    const lookup = scanQuery.data?.metadata?.lookupSource;
    if (!forceChoose && scanQuery.data?.status === 'COMPLETE' && autoId) {
      const lookupParam = lookup && lookup !== 'none' ? `&lookup=${encodeURIComponent(lookup)}` : '';
      navigate(`/app/products/${autoId}/analysis?scanId=${id}${lookupParam}`, { replace: true });
    }
  }, [scanQuery.data, forceChoose, id, navigate]);

  const searchQuery = useQuery({
    queryKey: ['manual-match-search', manualQuery],
    enabled: manualQuery.trim().length >= 2,
    queryFn: () =>
      api.get<{
        items: Array<{ id: string; name: string; category: string; brand?: { name: string } | null }>;
      }>(`/products/search?q=${encodeURIComponent(manualQuery.trim())}&pageSize=6`),
  });

  const confirmProduct = async (productId: string) => {
    setError(null);
    setConfirming(productId);
    try {
      await api.post(`/scans/${id}/confirm`, { productId });
      void qc.invalidateQueries({ queryKey: ['scans'] });
      navigate(`/app/products/${productId}/analysis`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Confirmation failed.');
    } finally {
      setConfirming(null);
    }
  };

  const submitUnknownProduct = async () => {
    setError(null);
    try {
      await api.post('/products/submissions', {
        type: subType,
        name: subName,
        brandName: subBrand || undefined,
        category: subCat,
        ingredientsText: subIngredients || undefined,
      });
      setSubSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Submission failed.');
    }
  };

  if (scanQuery.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    );
  }

  if (scanQuery.isError || !scanQuery.data) {
    return <ErrorState message="Could not load scan results." onRetry={() => scanQuery.refetch()} />;
  }

  const scan = scanQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">
          Identification Results
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Confirm the exact product below before AROGYA computes the analysis.
        </p>
      </div>

      {['UPLOADED', 'PROCESSING'].includes(scan.status) ? (
        <Card className="relative overflow-hidden p-8 text-center">
          <div className="scan-sweep-line pointer-events-none absolute inset-x-0 top-0 h-1 bg-forest-700" />
          <p className="text-base font-medium text-forest-900">
            Processing scan ({scan.progressStage ?? scan.status})…
          </p>
        </Card>
      ) : null}

      {scan.failureMessage ? (
        scan.failureCode === 'VISION_NOT_CONFIGURED' || scan.failureCode === 'OCR_NOT_CONFIGURED' ? (
          <IntegrationNotice
            title={scan.failureCode}
            message={scan.failureMessage}
          />
        ) : (
          <Card className="border-caution/70 bg-caution-bg p-4 text-sm text-caution-ink">
            <p className="font-semibold">
              {scan.failureCode === 'PRODUCT_NOT_FOUND_BARCODE'
                ? 'Not found in our database or Open Food Facts'
                : scan.failureCode === 'UNKNOWN_PRODUCT'
                ? 'Could not auto-identify this photo'
                : scan.failureCode ?? 'Notice'}
            </p>
            <p className="mt-1 text-xs leading-relaxed">{scan.failureMessage}</p>
            {scan.failureCode === 'PRODUCT_NOT_FOUND_BARCODE' ? (
              <Link
                to={`/app/scan/ingredients${scan.metadata?.barcode ? `?barcode=${encodeURIComponent(scan.metadata.barcode)}` : ''}`}
                className="mt-3 inline-block"
              >
                <Button size="sm">Upload Ingredient Label Photo</Button>
              </Link>
            ) : null}
          </Card>
        )
      ) : null}

      {error ? <ErrorState message={error} onRetry={() => setError(null)} /> : null}

      {scan.candidates.length > 0 ? (
        <div className="space-y-3">
          {scan.candidates.map((c, idx) => (
            <CandidateCard
              key={c.id}
              candidate={c}
              isLikely={scan.metadata?.matchDecision === 'LIKELY_MATCH' && idx === 0}
              busy={confirming === c.productId}
              onConfirm={() => confirmProduct(c.productId)}
            />
          ))}
        </div>
      ) : !['UPLOADED', 'PROCESSING'].includes(scan.status) ? (
        <EmptyState
          title="We could not identify this product"
          description="Try searching manually below, scan the ingredient label directly, or submit this product for our review queue."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to={`/app/scan/ingredients${scan.metadata?.barcode ? `?barcode=${encodeURIComponent(scan.metadata.barcode)}` : ''}`}>
                <Button>Upload Ingredient Label Photo</Button>
              </Link>
              <Button variant="outline" onClick={() => setShowSubmitModal(true)}>
                Submit Product for Review
              </Button>
            </div>
          }
        />
      ) : null}

      {/* Manual search fallback */}
      <Card className="space-y-3 p-5">
        <h2 className="text-base font-semibold text-ink">Search manually or enter a barcode</h2>
        {scan.metadata?.ocrKeywords && scan.metadata.ocrKeywords.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-ink-muted">Read from photo:</span>
            {scan.metadata.ocrKeywords.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() =>
                  setManualQuery((prev) =>
                    prev.toLowerCase().includes(kw.toLowerCase()) ? prev : `${prev} ${kw}`.trim()
                  )
                }
                className="rounded-full border border-mint-300 bg-mint-50 px-2.5 py-0.5 text-xs font-medium text-forest-900 hover:bg-mint-100"
              >
                + {kw}
              </button>
            ))}
          </div>
        ) : null}
        <Input
          value={manualQuery}
          onChange={(e) => setManualQuery(e.target.value)}
          placeholder="Search product name, brand, or barcode…"
        />
        {searchQuery.data?.items?.length ? (
          <div className="divide-y divide-line">
            {searchQuery.data.items.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-ink">{p.name}</p>
                  <p className="text-xs text-ink-muted">
                    {p.brand?.name ?? p.category} · {p.category}
                  </p>
                </div>
                <Button size="sm" onClick={() => confirmProduct(p.id)} disabled={confirming === p.id}>
                  Select
                </Button>
              </div>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={() => setShowSubmitModal(true)}>
            None of these — submit product
          </Button>
          <Link to="/app/scan/ingredients">
            <Button variant="ghost" size="sm">
              Switch to Ingredients Scan →
            </Button>
          </Link>
        </div>
      </Card>

      <Modal open={showSubmitModal} title="Submit Unknown Product" onClose={() => setShowSubmitModal(false)}>
        {subSaved ? (
          <div className="space-y-4">
            <p className="text-sm text-forest-700">
              Thank you! Your submission is queued for admin review. No unverified product was added live.
            </p>
            <Button onClick={() => setShowSubmitModal(false)}>Close</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              {(['FOOD', 'COSMETIC'] as const).map((t) => (
                <Button
                  key={t}
                  size="sm"
                  variant={subType === t ? 'primary' : 'outline'}
                  onClick={() => setSubType(t)}
                >
                  {t}
                </Button>
              ))}
            </div>
            <Input placeholder="Product name *" value={subName} onChange={(e) => setSubName(e.target.value)} />
            <Input placeholder="Brand name" value={subBrand} onChange={(e) => setSubBrand(e.target.value)} />
            <Input placeholder="Category * (e.g. Biscuits, Moisturizer)" value={subCat} onChange={(e) => setSubCat(e.target.value)} />
            <Textarea
              rows={4}
              placeholder="Ingredients list from label (optional)"
              value={subIngredients}
              onChange={(e) => setSubIngredients(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowSubmitModal(false)}>
                Cancel
              </Button>
              <Button onClick={submitUnknownProduct} disabled={!subName.trim() || !subCat.trim()}>
                Submit
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
