import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { RATING_BANDS, SCORE_DISCLAIMER, type RatingCategory } from '@arogya/shared';
import { cn } from '../../lib/formatters.js';

export function RatingBadge({
  rating,
  size = 'md',
}: {
  rating: string;
  size?: 'sm' | 'md';
}) {
  const key = (rating in RATING_BANDS ? rating : 'INSUFFICIENT_DATA') as RatingCategory;
  const meta = RATING_BANDS[key];

  const Icon =
    key === 'EXCELLENT'
      ? CheckCircle2
      : key === 'GOOD'
      ? Sparkles
      : key === 'POOR'
      ? AlertTriangle
      : key === 'BAD'
      ? XCircle
      : HelpCircle;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-medium',
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm'
      )}
      style={{
        backgroundColor: meta.bg,
        color: meta.color,
        borderColor: `${meta.color}40`,
      }}
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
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
  const stroke = 10;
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
          : `Insufficient data to calculate score`
      }
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#E4E2D9"
          strokeWidth={stroke}
        />
        {score !== null ? (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={meta.color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.75, ease: 'easeOut' }}
          />
        ) : null}
      </svg>
      <div className="absolute flex flex-col items-center justify-center text-center">
        <span className="font-display text-3xl font-semibold text-ink">
          {score !== null ? Math.round(score) : '—'}
        </span>
        <span className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
          {score !== null ? 'of 100' : 'No score'}
        </span>
      </div>
    </div>
  );
}

export function CompletenessMeter({ completeness }: { completeness: number }) {
  const pct = Math.round(Math.max(0, Math.min(1, completeness)) * 100);
  const label = pct >= 85 ? 'High data completeness' : pct >= 50 ? 'Partial data' : 'Low completeness';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-ink-muted">{label}</span>
        <span className="font-semibold text-ink">{pct}%</span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-[#ECEAE2]"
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
            backgroundColor: pct >= 85 ? '#1F5D3A' : pct >= 50 ? '#4DAA7A' : '#D64545',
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
        'flex items-start gap-2.5 rounded-2xl border border-line bg-white/80 px-4 py-3 text-xs leading-relaxed text-ink-muted',
        className
      )}
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" aria-hidden="true" />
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
      className="flex items-start gap-3 rounded-2xl border border-caution bg-caution-bg px-4 py-3.5 text-sm text-caution-ink"
    >
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed">
          {message} <span className="font-medium">(Setup: {setupDoc})</span>
        </p>
      </div>
    </div>
  );
}

export function AttributionFooter() {
  return (
    <footer className="mt-12 border-t border-line bg-white/60 py-8 text-xs text-ink-muted">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-display text-sm font-semibold text-forest-900">AROGYA</p>
          <p className="mt-0.5">Know What You Consume. Choose What Is Better.</p>
        </div>
        <div className="space-y-1 sm:text-right">
          <p>
            Product database attribution:{' '}
            <a
              href="https://world.openfoodfacts.org"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-forest-700"
            >
              Open Food Facts
            </a>{' '}
            &amp;{' '}
            <a
              href="https://world.openbeautyfacts.org"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-forest-700"
            >
              Open Beauty Facts
            </a>{' '}
            (ODbL 1.0 / DbCL 1.0; images CC BY-SA).
          </p>
          <p>Nutrition profiling informed by Nutri-Score 2023. Scores are informational estimates, not medical advice.</p>
        </div>
      </div>
    </footer>
  );
}
