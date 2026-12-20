import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../lib/api.js';
import { CandidateCard } from '../../components/domain/ScannerAndProduct.js';
import { IntegrationNotice, ScanProcessingCard } from '../../components/domain/ScorePrimitives.js';
import { Button, Card, EmptyState, ErrorState, Input, Modal, Skeleton, Textarea } from '../../components/ui/index.js';

interface ScanDetail {
  id: string;
  status: string;
  progressStage?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
  metadata?: { matchDecision?: string; integrationNotices?: string[]; ocrKeywords?: string[] };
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
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [showOthers, setShowOthers] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualQuery, setManualQuery] = useState('');
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [subName, setSubName] = useState('');
  const [subBrand, setSubBrand] = useState('');
  const [subCat, setSubCat] = useState('');
  const [subType, setSubType] = useState<'FOOD' | 'COSMETIC'>('FOOD');
  const [subIngredients, setSubIngredients] = useState('');
  const [subSaved, setSubSaved] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const scanQuery = useQuery({
    queryKey: ['scan', id],
    queryFn: () => api.get<ScanDetail>(`/scans/${id}`),
    refetchInterval: (q) =>
      q.state.data && ['UPLOADED', 'PROCESSING'].includes(q.state.data.status) ? 800 : false,
  });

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

  const openSubmitModal = () => {
    setSubSaved(false);
    setSubError(null);
    setShowSubmitModal(true);
  };

  const submitUnknownProduct = async () => {
    setSubError(null);
    setSubmitting(true);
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
      setSubError(err instanceof ApiError ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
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

  // Prefer the best match with highest confidence, then most complete data, then explicit pack size
  const sortedCandidates = [...scan.candidates].sort((a, b) => {
    if (Math.abs(b.confidence - a.confidence) > 0.02) return b.confidence - a.confidence;
    const compDiff = (b.product.dataCompleteness ?? 0) - (a.product.dataCompleteness ?? 0);
    if (compDiff !== 0) return compDiff;
    const aHasSize = a.product.quantity ? 1 : 0;
    const bHasSize = b.product.quantity ? 1 : 0;
    return bHasSize - aHasSize;
  });

  const topCandidate = sortedCandidates[0] ?? null;
  const otherCandidates = sortedCandidates.slice(1);
  const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const topNorm = topCandidate ? normName(topCandidate.product.name) : '';
  const allSameName =
    topCandidate !== null &&
    otherCandidates.length > 0 &&
    otherCandidates.every((c) => normName(c.product.name) === topNorm);
  const hasClearSingleChoice =
    topCandidate !== null &&
    (scan.metadata?.matchDecision === 'LIKELY_MATCH' ||
      otherCandidates.length === 0 ||
      allSameName);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {['UPLOADED', 'PROCESSING'].includes(scan.status)
            ? 'Checking your photo…'
            : hasClearSingleChoice
            ? 'Is this your product?'
            : sortedCandidates.length > 1
            ? 'Which product is this?'
            : 'Product match'}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {hasClearSingleChoice
            ? 'Tap below to view its score, ingredients, and daily takeaway.'
            : sortedCandidates.length > 1
            ? 'Pick the closest match to view its full report.'
            : 'Search below or scan the back-of-pack ingredients label instead.'}
        </p>
      </div>

      {['UPLOADED', 'PROCESSING'].includes(scan.status) ? (
        <ScanProcessingCard
          title="Identifying your product…"
          stage={scan.progressStage}
          steps={[
            { key: 'checking_quality', label: 'Checking photo quality & orientation' },
            { key: 'identifying_product', label: 'Reading pack branding & matching databases' },
            { key: 'awaiting_confirmation', label: 'Finding the best match' },
          ]}
        />
      ) : null}

      {scan.failureMessage ? (
        <IntegrationNotice
          title={scan.failureCode ?? 'Notice'}
          message={scan.failureMessage}
        />
      ) : null}

      {error ? <ErrorState message={error} onRetry={() => setError(null)} /> : null}

      {sortedCandidates.length > 0 ? (
        <div className="space-y-3">
          {topCandidate ? (
            <CandidateCard
              candidate={topCandidate}
              isPrimary
              busy={confirming === topCandidate.productId}
              onConfirm={() => confirmProduct(topCandidate.productId)}
            />
          ) : null}

          {otherCandidates.length > 0 && hasClearSingleChoice ? (
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowOthers((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
              >
                {showOthers ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {allSameName
                  ? `Wrong pack size? See ${otherCandidates.length} other ${otherCandidates.length === 1 ? 'listing' : 'listings'}`
                  : `Not this one? See ${otherCandidates.length} other ${otherCandidates.length === 1 ? 'match' : 'matches'}`}
              </button>
              {showOthers ? (
                <div className="space-y-2.5">
                  {otherCandidates.map((c) => (
                    <CandidateCard
                      key={c.id}
                      candidate={c}
                      busy={confirming === c.productId}
                      onConfirm={() => confirmProduct(c.productId)}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : otherCandidates.length > 0 ? (
            <div className="space-y-2.5">
              {otherCandidates.map((c) => (
                <CandidateCard
                  key={c.id}
                  candidate={c}
                  busy={confirming === c.productId}
                  onConfirm={() => confirmProduct(c.productId)}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : !['UPLOADED', 'PROCESSING'].includes(scan.status) ? (
        <EmptyState
          title="We could not identify this product"
          description="Try searching manually below, scan the ingredient label directly, or submit this product for our review queue."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/app/scan/ingredients">
                <Button>Scan Ingredients Instead</Button>
              </Link>
              <Button variant="outline" onClick={openSubmitModal}>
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
                className="rounded-md border border-accent-border bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-mint-100"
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
          <Button variant="outline" size="sm" onClick={openSubmitModal}>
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
            <p className="text-sm text-accent">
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
            {subError ? (
              <p role="alert" className="rounded-xl bg-danger-bg px-3 py-2 text-xs text-danger-ink">
                {subError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowSubmitModal(false)}>
                Cancel
              </Button>
              <Button onClick={submitUnknownProduct} disabled={submitting || !subName.trim() || !subCat.trim()}>
                {submitting ? 'Submitting…' : 'Submit'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
