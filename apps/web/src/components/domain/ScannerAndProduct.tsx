import { useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, ImagePlus, Trash2, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MAX_IMAGES_PER_SCAN } from '@arogya/shared';
import { checkImageQuality, type ClientImageCheck } from '../../lib/imageQuality.js';
import { pickPer100Nutrition, safeExternalUrl } from '../../lib/formatters.js';
import { Badge, Button, Card, Textarea } from '../ui/index.js';
import { RatingBadge } from './ScorePrimitives.js';

export function QualityWarning({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-caution bg-caution-bg px-3 py-2 text-xs text-caution-ink"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <ul className="space-y-0.5">
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  );
}

export function ImageUploader({
  items,
  onChange,
  disabled = false,
  guidanceTitle = 'Frame the full label',
}: {
  items: ClientImageCheck[];
  onChange: (next: ClientImageCheck[]) => void;
  disabled?: boolean;
  guidanceTitle?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [checking, setChecking] = useState(false);
  const [dragging, setDragging] = useState(false);

  const handleFiles = async (fileList: FileList | null) => {
    if (disabled || !fileList || fileList.length === 0) return;
    setChecking(true);
    try {
      const remaining = MAX_IMAGES_PER_SCAN - items.length;
      const selected = Array.from(fileList).slice(0, Math.max(0, remaining));
      const checked = await Promise.all(selected.map(checkImageQuality));
      onChange([...items, ...checked]);
    } finally {
      setChecking(false);
    }
  };

  const removeAt = (idx: number) => {
    const next = [...items];
    const [removed] = next.splice(idx, 1);
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    onChange(next);
  };

  return (
    <div className="space-y-4">
      {/* Camera-guided capture frame (adapted pattern with corner brackets) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) void handleFiles(e.dataTransfer.files);
        }}
        className={`relative overflow-hidden rounded-tile border border-dashed p-8 text-center transition-colors ${
          dragging
            ? 'border-forest-700 bg-mint-100/70'
            : 'border-forest-700/40 bg-mint-50/60'
        }`}
      >
        <span className="pointer-events-none absolute left-4 top-4 h-7 w-7 rounded-tl-xl border-l-2 border-t-2 border-forest-700" />
        <span className="pointer-events-none absolute right-4 top-4 h-7 w-7 rounded-tr-xl border-r-2 border-t-2 border-forest-700" />
        <span className="pointer-events-none absolute bottom-4 left-4 h-7 w-7 rounded-bl-xl border-b-2 border-l-2 border-forest-700" />
        <span className="pointer-events-none absolute bottom-4 right-4 h-7 w-7 rounded-br-xl border-b-2 border-r-2 border-forest-700" />

        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-forest-700 shadow-soft">
          <ImagePlus className="h-6 w-6" aria-hidden="true" />
        </div>
        <h3 className="font-display text-lg font-semibold text-forest-900">{guidanceTitle}</h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-ink-muted">
          Hold steady in bright, even light. Upload 1 to {MAX_IMAGES_PER_SCAN} photos (JPEG, PNG, or WebP, max 10 MB each).
        </p>

        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Button
            variant="primary"
            disabled={disabled || checking || items.length >= MAX_IMAGES_PER_SCAN}
            onClick={() => cameraRef.current?.click()}
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            Take photo
          </Button>
          <Button
            variant="outline"
            disabled={disabled || checking || items.length >= MAX_IMAGES_PER_SCAN}
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Choose files
          </Button>
        </div>

        <input
          ref={cameraRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        {checking ? (
          <p className="mt-3 text-xs font-medium text-forest-700">Checking photo sharpness & lighting…</p>
        ) : null}
      </div>

      {/* Multi-image tray */}
      {items.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, idx) => (
            <Card key={`${item.file.name}-${idx}`} className="p-3">
              <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-canvas">
                <img
                  src={item.previewUrl}
                  alt={`Selected photo ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  aria-label={`Remove photo ${idx + 1}`}
                  onClick={() => removeAt(idx)}
                  className="absolute right-2 top-2 rounded-lg bg-black/60 p-1.5 text-white hover:bg-black/80"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-ink">{item.file.name}</span>
                  <span className="shrink-0 text-ink-subtle">
                    {item.width > 0 ? `${item.width}×${item.height}` : ''}
                  </span>
                </div>
                {item.error ? (
                  <p className="text-xs font-medium text-danger">{item.error}</p>
                ) : (
                  <QualityWarning warnings={item.warnings} />
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function EditableTextReview({
  value,
  onChange,
  lowConfidenceTokens = [],
}: {
  value: string;
  onChange: (next: string) => void;
  lowConfidenceTokens?: string[];
}) {
  return (
    <div className="space-y-2">
      <label htmlFor="ocr-review-editor" className="block text-sm font-medium text-ink">
        Review &amp; edit extracted label text
      </label>
      <Textarea
        id="ocr-review-editor"
        rows={8}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Paste or edit the exact ingredient list from the package label, separated by commas..."
      />
      {lowConfidenceTokens.length > 0 ? (
        <div className="rounded-xl border border-caution/60 bg-caution-bg p-3 text-xs text-caution-ink">
          <p className="font-semibold">Low-confidence tokens — please double-check against the photo:</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {lowConfidenceTokens.map((tok, i) => (
              <span
                key={`${tok}-${i}`}
                className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-xs text-caution-ink"
              >
                {tok}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ProductCard({
  product,
  score,
  rating,
  subtitle,
  action,
}: {
  product: {
    id: string;
    name: string;
    category: string;
    type: string;
    quantity?: string | null;
    brand?: { name: string } | null;
    images?: Array<{ storageKey: string }>;
  };
  score?: number | null;
  rating?: string | null;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const imageUrl = !imgFailed ? safeExternalUrl(product.images?.[0]?.storageKey) : null;

  return (
    <Card className="flex flex-col gap-3 p-4 transition-shadow hover:shadow-elevated">
      <Link to={`/app/products/${product.id}/analysis`} className="flex items-start gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-canvas text-xs font-medium text-ink-subtle">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={product.name}
              className="h-full w-full object-cover"
              onError={() => setImgFailed(true)}
            />
          ) : (
            product.type
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-ink-muted">
            {product.brand?.name ?? product.category}
            {product.quantity ? ` · ${product.quantity}` : ''}
          </p>
          <h3 className="truncate text-base font-semibold text-ink">{product.name}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {rating ? <RatingBadge rating={rating} size="sm" /> : null}
            {score !== null && score !== undefined ? (
              <span className="text-xs font-semibold text-ink">{Math.round(score)}/100</span>
            ) : null}
          </div>
          {subtitle ? <p className="mt-1 text-xs text-forest-700">{subtitle}</p> : null}
        </div>
      </Link>
      {action ? <div className="flex justify-end">{action}</div> : null}
    </Card>
  );
}

export function CandidateCard({
  candidate,
  onConfirm,
  busy = false,
  isLikely = false,
}: {
  candidate: {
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
  };
  onConfirm: () => void;
  busy?: boolean;
  isLikely?: boolean;
}) {
  const pct = Math.round(candidate.confidence * 100);
  return (
    <Card className={`p-4 ${isLikely ? 'border-forest-700 ring-1 ring-forest-700/20' : ''}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {isLikely ? <Badge tone="forest">Likely match</Badge> : <Badge>#{candidate.rank}</Badge>}
            <span className="text-xs font-medium text-ink-muted">{pct}% match confidence</span>
          </div>
          <h3 className="text-lg font-semibold text-ink">{candidate.product.name}</h3>
          <p className="text-sm text-ink-muted">
            {candidate.product.brand?.name ?? 'Unlisted brand'} · {candidate.product.category}
            {candidate.product.quantity ? ` · ${candidate.product.quantity}` : ''}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {candidate.product.dataCompleteness !== undefined && candidate.product.dataCompleteness > 0 ? (
              <Badge tone={candidate.product.dataCompleteness >= 0.8 ? 'forest' : 'caution'}>
                {Math.round(candidate.product.dataCompleteness * 100)}% data
              </Badge>
            ) : null}
            {candidate.evidence?.matchedBrandText ? (
              <Badge tone="mint">Brand: {candidate.evidence.matchedBrandText}</Badge>
            ) : null}
            {candidate.evidence?.matchedNameText ? (
              <Badge tone="mint">Name matched</Badge>
            ) : null}
            {candidate.evidence?.matchedPackSize ? (
              <Badge tone="mint">Pack: {candidate.evidence.matchedPackSize}</Badge>
            ) : null}
          </div>
        </div>
        <Button onClick={onConfirm} disabled={busy} className="shrink-0">
          <Check className="h-4 w-4" aria-hidden="true" />
          Confirm product
        </Button>
      </div>
    </Card>
  );
}

export function ComparisonTable({
  products,
}: {
  products: Array<{
    id: string;
    name: string;
    type: string;
    category: string;
    brand?: { name: string } | null;
    nutrition?: Array<{
      basis: string;
      energyKcal?: number | null;
      sugars?: number | null;
      saturatedFat?: number | null;
      protein?: number | null;
      fibre?: number | null;
      salt?: number | null;
    }>;
    latestAnalysis?: {
      totalScore?: number | null;
      rating?: string;
      completeness?: number;
      ruleSetVersion?: string;
    } | null;
  }>;
}) {
  const allCosmetic = products.length > 0 && products.every((p) => p.type === 'COSMETIC');
  const rows: Array<{ label: string; render: (p: (typeof products)[number]) => React.ReactNode }> = [
    {
      label: 'AROGYA Score',
      render: (p) =>
        p.latestAnalysis?.totalScore != null ? (
          <span className="font-display text-xl font-semibold text-forest-900">
            {Math.round(p.latestAnalysis.totalScore)}/100
          </span>
        ) : (
          'Insufficient data'
        ),
    },
    {
      label: 'Rating',
      render: (p) => <RatingBadge rating={p.latestAnalysis?.rating ?? 'INSUFFICIENT_DATA'} size="sm" />,
    },
    {
      label: 'Completeness',
      render: (p) => `${Math.round((p.latestAnalysis?.completeness ?? 0) * 100)}%`,
    },
    {
      label: 'Category',
      render: (p) => p.category,
    },
    ...(allCosmetic
      ? []
      : [
          {
            label: 'Energy (per 100g/ml)',
            render: (p: (typeof products)[number]) => {
              const n = pickPer100Nutrition(p.nutrition);
              return n?.energyKcal != null ? `${n.energyKcal} kcal` : '—';
            },
          },
          {
            label: 'Sugars',
            render: (p: (typeof products)[number]) => {
              const n = pickPer100Nutrition(p.nutrition);
              return n?.sugars != null ? `${n.sugars} g` : '—';
            },
          },
          {
            label: 'Saturated fat',
            render: (p: (typeof products)[number]) => {
              const n = pickPer100Nutrition(p.nutrition);
              return n?.saturatedFat != null ? `${n.saturatedFat} g` : '—';
            },
          },
          {
            label: 'Fibre',
            render: (p: (typeof products)[number]) => {
              const n = pickPer100Nutrition(p.nutrition);
              return n?.fibre != null ? `${n.fibre} g` : '—';
            },
          },
          {
            label: 'Protein',
            render: (p: (typeof products)[number]) => {
              const n = pickPer100Nutrition(p.nutrition);
              return n?.protein != null ? `${n.protein} g` : '—';
            },
          },
          {
            label: 'Salt',
            render: (p: (typeof products)[number]) => {
              const n = pickPer100Nutrition(p.nutrition);
              return n?.salt != null ? `${n.salt} g` : '—';
            },
          },
        ]),
  ];

  return (
    <div className="overflow-x-auto rounded-card border border-line bg-white shadow-soft">
      <table className="w-full min-w-[540px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line bg-canvas/80">
            <th className="p-4 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Metric
            </th>
            {products.map((p) => (
              <th key={p.id} className="p-4">
                <p className="text-xs font-normal text-ink-muted">{p.brand?.name ?? ''}</p>
                <p className="font-semibold text-ink">{p.name}</p>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-line last:border-0">
              <td className="p-4 font-medium text-ink-muted">{row.label}</td>
              {products.map((p) => (
                <td key={p.id} className="p-4 text-ink">
                  {row.render(p)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
