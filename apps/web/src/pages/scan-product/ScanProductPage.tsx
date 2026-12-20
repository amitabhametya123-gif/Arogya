import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../lib/api.js';
import type { ClientImageCheck } from '../../lib/imageQuality.js';
import { ImageUploader } from '../../components/domain/ScannerAndProduct.js';
import { IntegrationNotice } from '../../components/domain/ScorePrimitives.js';
import { Button, Card, ErrorState } from '../../components/ui/index.js';

export function ScanProductPage() {
  const navigate = useNavigate();
  const [images, setImages] = useState<ClientImageCheck[]>([]);
  const imagesRef = useRef<ClientImageCheck[]>([]);
  imagesRef.current = images;
  useEffect(() => {
    return () => {
      for (const item of imagesRef.current) URL.revokeObjectURL(item.previewUrl);
    };
  }, []);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ['integrations', 'status'],
    queryFn: () =>
      api.get<{
        ocr: { configured: boolean; provider: string };
        vision: { configured: boolean; provider: string };
      }>('/integrations/status'),
  });

  const handleUpload = async () => {
    setError(null);
    const valid = images.filter((i) => !i.error);
    if (valid.length === 0) {
      setError('Please select at least one valid JPEG, PNG, or WebP photo.');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      for (const item of valid) fd.append('images', item.file);
      const scan = await api.upload<{ id: string }>('/scans/product', fd);
      navigate(`/app/scan/${scan.id}/match`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">Scan Product Photo</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Upload front, back, or side photos of a packaged food or cosmetic product to identify candidate matches.
        </p>
      </div>

      {statusQuery.data && !statusQuery.data.vision.configured ? (
        <IntegrationNotice
          title={
            statusQuery.data.ocr.configured
              ? `Using ${statusQuery.data.ocr.provider} OCR + live Open Food/Beauty Facts search`
              : 'Vision identification is not configured on this server'
          }
          message={
            statusQuery.data.ocr.configured
              ? 'No paid API key needed to start — AROGYA reads text directly from your photo locally and matches real database products. Add ANTHROPIC_API_KEY only if you want upgraded AI visual packaging understanding.'
              : 'You can still upload photos or search manually, and Ingredients Photo Scan works with direct text entry. Add ANTHROPIC_API_KEY to enable automated front-of-pack identification.'
          }
        />
      ) : null}

      <ImageUploader
        items={images}
        onChange={setImages}
        disabled={submitting}
        guidanceTitle="Capture front of pack clearly"
      />

      {/* Short Next steps checklist */}
      <Card className="p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Photo tips</p>
        <ul className="mt-2 grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
          <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-forest-700" /> Hold steady &amp; avoid motion blur</li>
          <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-forest-700" /> Use even, bright lighting without glare</li>
          <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-forest-700" /> Keep one single product inside the frame</li>
          <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-forest-700" /> Add back-of-pack photo if brand is regional</li>
        </ul>
      </Card>

      {error ? <ErrorState message={error} onRetry={() => setError(null)} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/app/scan/ingredients" className="text-sm font-medium text-forest-700 hover:underline">
          Prefer to scan ingredients directly? →
        </Link>
        <div className="flex items-center gap-3">
          <Link to="/app">
            <Button variant="outline">
              <Search className="h-4 w-4" /> Search manually
            </Button>
          </Link>
          <Button onClick={handleUpload} disabled={submitting || images.length === 0}>
            {submitting ? 'Scanning…' : 'Identify product'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {submitting ? (
        <div className="relative overflow-hidden rounded-2xl border border-mint-300 bg-mint-50 p-5 text-center">
          <div className="scan-sweep-line pointer-events-none absolute inset-x-0 top-0 h-1 bg-forest-700/70" />
          <p className="text-sm font-medium text-forest-900">Uploading, checking quality &amp; identifying…</p>
        </div>
      ) : null}
    </div>
  );
}
