import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Info,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { RATING_BANDS, SCORE_DISCLAIMER, type RatingCategory } from '@arogya/shared';
import { cn } from '../../lib/formatters.js';

function ratingVars(key: RatingCategory): { color: string; bg: string } {
  switch (key) {
    case 'EXCELLENT':
      return { color: 'var(--rating-excellent)', bg: 'var(--rating-excellent-bg)' };
    case 'GOOD':
      return { color: 'var(--rating-good)', bg: 'var(--rating-good-bg)' };
    case 'POOR':
      return { color: 'var(--rating-poor)', bg: 'var(--rating-poor-bg)' };
    case 'BAD':
      return { color: 'var(--rating-bad)', bg: 'var(--rating-bad-bg)' };
    default:
      return { color: 'var(--rating-none)', bg: 'var(--rating-none-bg)' };
  }
}

export function RatingBadge({
  rating,
  size = 'md',
}: {
  rating: string;
  size?: 'sm' | 'md';
}) {
  const key = (rating in RATING_BANDS ? rating : 'INSUFFICIENT_DATA') as RatingCategory;
  const meta = RATING_BANDS[key];
  const vars = ratingVars(key);

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border border-transparent font-medium',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      )}
      style={{
        backgroundColor: vars.bg,
        color: vars.color,
      }}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: vars.color }}
        aria-hidden="true"
      />
      <span>{meta.label}</span>
    </span>
  );
}

export function ScoreRing({
  score,
  rating,
  size = 128,
}: {
  score: number | null;
  rating: string;
  size?: number;
}) {
  const key = (rating in RATING_BANDS ? rating : 'INSUFFICIENT_DATA') as RatingCategory;
  const meta = RATING_BANDS[key];
  const vars = ratingVars(key);
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = score !== null ? Math.max(0, Math.min(100, score)) : 0;
  const dashOffset = circumference * (1 - pct / 100);

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={
        score !== null
          ? `AROGYA score ${score} out of 100, rated ${meta.label}`
          : 'Insufficient data to calculate score'
      }
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--track)"
          strokeWidth={stroke}
        />
        {score !== null ? (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={vars.color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.65, ease: 'easeOut' }}
          />
        ) : null}
      </svg>
      <div className="absolute flex flex-col items-center justify-center text-center">
        <span className="font-display text-3xl font-semibold tabular-nums text-ink">
          {score !== null ? Math.round(score) : '—'}
        </span>
        <span className="text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
          {score !== null ? 'out of 100' : 'no score'}
        </span>
      </div>
    </div>
  );
}

export function CompletenessMeter({ completeness }: { completeness: number }) {
  const pct = Math.round(Math.max(0, Math.min(1, completeness)) * 100);
  const label = pct >= 85 ? 'Data completeness' : pct >= 50 ? 'Partial data' : 'Low completeness';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-ink-muted">{label}</span>
        <span className="font-medium tabular-nums text-ink">{pct}%</span>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-track"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Data completeness"
      >
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            backgroundColor:
              pct >= 85
                ? 'var(--rating-excellent)'
                : pct >= 50
                ? 'var(--rating-good)'
                : 'var(--rating-bad)',
          }}
        />
      </div>
    </div>
  );
}

export function DisclaimerBanner({ className }: { className?: string }) {
  return (
    <div
      role="note"
      className={cn(
        'flex items-start gap-2 rounded-lg border border-line bg-subtle/60 px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted',
        className
      )}
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
      <p>{SCORE_DISCLAIMER}</p>
    </div>
  );
}

export function IntegrationNotice({
  title,
  message,
  setupDoc = 'docs/SETUP.md',
}: {
  title: string;
  message: string;
  setupDoc?: string;
}) {
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-lg border border-caution-border bg-caution-bg px-4 py-3 text-sm text-caution-ink"
    >
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div>
        <p className="text-xs font-semibold">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed opacity-90">
          {message} <span className="font-medium">(Setup: {setupDoc})</span>
        </p>
      </div>
    </div>
  );
}

export function ScanProcessingCard({
  title,
  stage,
  steps,
}: {
  title: string;
  stage?: string | null;
  steps: Array<{ key: string; label: string }>;
}) {
  const activeIdx = Math.max(
    0,
    steps.findIndex((s) => s.key === stage)
  );
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-card border border-line bg-surface p-8 shadow-soft"
    >
      <div className="flex flex-col items-center text-center">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-accent-border bg-accent-soft text-accent">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        </div>
        <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Usually takes just a few seconds.
        </p>
      </div>

      <div className="mx-auto mt-6 max-w-sm divide-y divide-line overflow-hidden rounded-lg border border-line">
        {steps.map((step, idx) => {
          const done = idx < activeIdx;
          const active = idx === activeIdx;
          return (
            <div
              key={step.key}
              className={cn(
                'flex items-center gap-3 px-4 py-2.5 text-xs transition-colors',
                active ? 'bg-subtle font-medium text-ink' : done ? 'text-ink-muted' : 'text-ink-subtle'
              )}
            >
              {done ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              ) : active ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" aria-hidden="true" />
              ) : (
                <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-line-strong" />
              )}
              <span>{step.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AttributionFooter() {
  return (
    <footer className="mt-14 border-t border-line py-8 text-xs text-ink-subtle">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="font-display text-sm font-semibold text-ink">AROGYA</span>
          <span className="ml-2">Know what you consume.</span>
        </div>
        <div className="space-y-0.5 sm:text-right">
          <p>
            Data:{' '}
            <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer" className="underline hover:text-ink">
              Open Food Facts
            </a>{' '}
            &amp;{' '}
            <a href="https://world.openbeautyfacts.org" target="_blank" rel="noreferrer" className="underline hover:text-ink">
              Open Beauty Facts
            </a>{' '}
            (ODbL 1.0) · Nutri-Score 2023.
          </p>
          <p>Informational estimates only — not medical advice.</p>
        </div>
      </div>
    </footer>
  );
}
