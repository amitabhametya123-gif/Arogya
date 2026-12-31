import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, FileText } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../lib/api.js';
import type { ClientImageCheck } from '../../lib/imageQuality.js';
import { ImageUploader } from '../../components/domain/ScannerAndProduct.js';
import { IntegrationNotice } from '../../components/domain/ScorePrimitives.js';
import { Button, Card, ErrorState, Input, Tabs, Textarea } from '../../components/ui/index.js';

export function ScanIngredientsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialBarcode = searchParams.get('barcode') ?? '';
  const [barcode, setBarcode] = useState(initialBarcode);
  const [mode, setMode] = useState<'photo' | 'manual'>('photo');
  const [images, setImages] = useState<ClientImageCheck[]>([]);
  const [manualText, setManualText] = useState('');
  const [productType, setProductType] = useState<'FOOD' | 'COSMETIC'>('FOOD');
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

  const handlePhotoSubmit = async () => {
    setError(null);
    const valid = images.filter((i) => !i.error);
    if (valid.length === 0) {
      setError('Please select at least one valid image.');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      for (const item of valid) fd.append('images', item.file);
      const cleanBarcode = barcode.replace(/[^0-9]/g, '');
      if (cleanBarcode.length >= 8 && cleanBarcode.length <= 14) {
        fd.append('barcode', cleanBarcode);
      }
      const scan = await api.upload<{ id: string }>('/scans/ingredients', fd);
      navigate(`/app/scan/${scan.id}/ingredients`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualSubmit = async () => {
    setError(null);
    if (manualText.trim().length < 2) {
      setError('Please paste or type the ingredient list from the label.');
      return;
    }
    setSubmitting(true);
    try {
      const cleanBarcode = barcode.replace(/[^0-9]/g, '');
      const scan = await api.post<{ id: string }>('/scans/ingredients/manual', {
        rawText: manualText.trim(),
        productType,
        ...(cleanBarcode.length >= 8 && cleanBarcode.length <= 14 ? { barcode: cleanBarcode } : {}),
      });
      navigate(`/app/scan/${scan.id}/ingredients`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create review session.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold text-forest-900">
          Scan Ingredients Photo
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Upload clear photos of the ingredients list (and nutrition table) — you will review and edit the text before scoring and saving it to our database.
        </p>
      </div>

      <Card className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-ink-muted">
          <p className="font-semibold text-ink">Optional barcode</p>
          <p>Helps link this label photo to the exact product for future scans.</p>
        </div>
        <Input
          type="text"
          inputMode="numeric"
          value={barcode}
          onChange={(e) => setBarcode(e.target.value)}
          placeholder="e.g. 8901058851755"
          className="sm:max-w-[220px]"
          aria-label="Optional product barcode"
        />
      </Card>

      {statusQuery.data && !statusQuery.data.ocr.configured ? (
        <IntegrationNotice
          title="Server OCR is not configured (placeholder active)"
          message="No fake OCR output is ever returned. You can upload photos for storage/review or switch to Paste / Type Label Text below to run the complete real parser, reference lookup, and scoring engine."
        />
      ) : statusQuery.data?.ocr.provider === 'tesseract_js' ? (
        <IntegrationNotice
          title="Local Tesseract.js OCR active (free, no API key required)"
          message="Photos are read locally on this server. Accuracy on curved or glossy labels may vary, so always review the extracted text before confirming. Add GOOGLE_CLOUD_VISION_API_KEY for higher multilingual (English/Hindi/Bengali) accuracy."
        />
      ) : null}

      <Tabs
        tabs={[
          { id: 'photo', label: 'Photo Upload' },
          { id: 'manual', label: 'Paste / Type Label Text' },
        ]}
        active={mode}
        onChange={(id) => setMode(id as 'photo' | 'manual')}
      />

      {mode === 'photo' ? (
        <div className="space-y-4">
          <ImageUploader
            items={images}
            onChange={setImages}
            disabled={submitting}
            guidanceTitle="Capture the entire ingredient label"
          />
          <div className="flex justify-end">
            <Button onClick={handlePhotoSubmit} disabled={submitting || images.length === 0}>
              {submitting ? 'Reading label…' : 'Extract & review text'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : (
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-ink">Product type:</span>
            {(['FOOD', 'COSMETIC'] as const).map((t) => (
              <Button
                key={t}
                size="sm"
                variant={productType === t ? 'primary' : 'outline'}
                onClick={() => setProductType(t)}
              >
                {t === 'FOOD' ? 'Food / Beverage' : 'Cosmetic / Personal Care'}
              </Button>
            ))}
          </div>
          <Textarea
            rows={8}
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder={
              productType === 'FOOD'
                ? 'Example: Wheat flour (52%), sugar, citric acid (INS 330), soy lecithin (E322)...'
                : 'Example: Aqua, Glycerin, Niacinamide, Phenoxyethanol, Linalool...'
            }
          />
          <div className="flex justify-end">
            <Button onClick={handleManualSubmit} disabled={submitting || !manualText.trim()}>
              <FileText className="h-4 w-4" />
              {submitting ? 'Preparing review…' : 'Review & analyze'}
            </Button>
          </div>
        </Card>
      )}

      {error ? <ErrorState message={error} onRetry={() => setError(null)} /> : null}
    </div>
  );
}
