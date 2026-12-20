import { ExternalLink } from 'lucide-react';
import { NO_REFERENCE_TEXT, percentOfReferenceIntake, type REFERENCE_INTAKES } from '@arogya/shared';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { cn, formatNumber, formatProvenanceLabel, safeExternalUrl } from '../../lib/formatters.js';
import { Badge, Card } from '../ui/index.js';

export interface DisplayFactor {
  id: string;
  label: string;
  detail: string;
  impact: number;
  source?: string;
  evidenceGrade?: string;
  tag?: string;
}

export function FactorList({
  title,
  items,
  variant,
}: {
  title: string;
  items: DisplayFactor[];
  variant: 'positive' | 'concern';
}) {
  if (items.length === 0) return null;
  const isPos = variant === 'positive';
  return (
    <Card className="p-0 overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h3 className="flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-wider text-ink-muted">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: isPos ? 'var(--rating-excellent)' : 'var(--rating-bad)' }}
            aria-hidden="true"
          />
          {title}
        </h3>
        <span className="text-xs tabular-nums text-ink-subtle">{items.length}</span>
      </div>
      <ul className="divide-y divide-line">
        {items.map((item) => {
          const isMild = item.tag === 'LOW' || item.tag === 'GOOD' || item.tag === 'OK' || item.tag === 'LOW RISK';
          const dotColor = isPos
            ? 'var(--rating-excellent)'
            : item.tag === 'HIGH' || item.tag === 'BANNED'
            ? 'var(--rating-bad)'
            : isMild
            ? 'var(--rating-good)'
            : 'var(--rating-poor)';
          return (
            <li key={item.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: dotColor }}
                    aria-hidden="true"
                  />
                  <span className="text-sm font-medium text-ink">{item.label}</span>
                </div>
                <p className="mt-0.5 pl-3.5 text-xs text-ink-muted">{item.detail}</p>
                {item.source ? (
                  <p className="mt-0.5 pl-3.5 text-[11px] text-ink-subtle">Source: {item.source}</p>
                ) : null}
              </div>
              <span
                className={cn(
                  'shrink-0 text-xs font-medium tabular-nums',
                  isPos ? 'text-accent' : 'text-danger-ink'
                )}
              >
                {item.impact > 0 ? `+${item.impact}` : item.impact}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function EvidenceBadge({ grade }: { grade?: string | null }) {
  const g = (grade ?? 'NONE').toUpperCase();
  const label =
    g === 'STRONG'
      ? 'Strong evidence'
      : g === 'LIMITED'
      ? 'Limited evidence'
      : g === 'CONFLICTING'
      ? 'Mixed evidence'
      : 'No grade';
  const tone = g === 'STRONG' ? 'mint' : g === 'LIMITED' || g === 'CONFLICTING' ? 'caution' : 'neutral';
  return <Badge tone={tone}>{label}</Badge>;
}

export function AdditiveChip({
  code,
  riskLevel,
}: {
  code: string;
  riskLevel?: string | null;
}) {
  const risk = (riskLevel ?? 'UNKNOWN').toUpperCase();
  const tone =
    risk === 'HIGH' ? 'danger' : risk === 'MODERATE' || risk === 'LOW' ? 'caution' : risk === 'NONE' ? 'mint' : 'neutral';
  const riskLabel =
    risk === 'NONE' ? 'Safe' : risk === 'LOW' ? 'Low risk' : risk === 'MODERATE' ? 'Moderate' : risk === 'HIGH' ? 'High risk' : 'Unrated';
  return (
    <Badge tone={tone}>
      {code} · {riskLabel}
    </Badge>
  );
}

export function NutrientBar({
  label,
  field,
  value,
  unit = 'g',
  provenance,
  invertGood = false,
}: {
  label: string;
  field: keyof typeof REFERENCE_INTAKES;
  value: number | null | undefined;
  unit?: string;
  provenance?: string;
  invertGood?: boolean;
}) {
  const pct = percentOfReferenceIntake(field, value);
  const clamped = pct !== null ? Math.min(100, pct) : 0;
  const barColor =
    pct === null
      ? 'var(--border-strong)'
      : invertGood
      ? pct >= 15
        ? 'var(--rating-excellent)'
        : 'var(--rating-good)'
      : pct >= 30
      ? 'var(--rating-bad)'
      : pct >= 15
      ? 'var(--caution)'
      : 'var(--rating-good)';

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <div className="flex items-center gap-2">
          <span className="font-medium text-ink">{label}</span>
          {provenance === 'estimate' ? (
            <span className="text-[11px] text-caution-ink">({formatProvenanceLabel(provenance)})</span>
          ) : null}
        </div>
        <span className="tabular-nums text-sm font-medium text-ink">
          {value != null ? `${formatNumber(value)} ${unit}` : '—'}
          {pct !== null ? (
            <span className="ml-1.5 text-xs font-normal text-ink-subtle">{pct}% RI</span>
          ) : null}
        </span>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-track"
        role="img"
        aria-label={`${label}: ${value != null ? `${value} ${unit}` : 'not declared'}`}
      >
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${clamped}%`, backgroundColor: barColor }}
        />
      </div>
    </div>
  );
}

export function MacroDonut({
  carbs,
  fat,
  protein,
  fibre,
}: {
  carbs?: number | null;
  fat?: number | null;
  protein?: number | null;
  fibre?: number | null;
}) {
  const data = [
    { name: 'Carbs', value: carbs ?? 0, color: '#6ba88b' },
    { name: 'Fat', value: fat ?? 0, color: '#d9a441' },
    { name: 'Protein', value: protein ?? 0, color: '#1b5435' },
    { name: 'Fibre', value: fibre ?? 0, color: '#4c9a72' },
  ].filter((d) => d.value > 0);

  if (data.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center rounded-lg border border-dashed border-line text-xs text-ink-muted">
        Not enough macronutrient values to chart.
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row">
      <div className="h-36 w-36 shrink-0" role="img" aria-label="Macronutrient breakdown chart">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={42} outerRadius={64} paddingAngle={2} stroke="none">
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip formatter={(val: number) => `${val} g`} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="grid w-full max-w-xs grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {data.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
            <span className="flex items-center gap-2 text-xs text-ink-muted">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
              {entry.name}
            </span>
            <span className="tabular-nums text-xs font-semibold text-ink">{formatNumber(entry.value)} g</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface IngredientCardItem {
  position: number;
  rawText: string;
  canonicalName?: string | null;
  inciName?: string | null;
  percentage?: number | null;
  status: string;
  category?: string;
  eNumber?: string | null;
  insNumber?: string | null;
  functions?: string[];
  riskLevel?: string | null;
  evidenceGrade?: string | null;
  description?: string | null;
  aiSummary?: string | null;
  aiRole?: string | null;
  allergens?: string[];
  isFragranceAllergen?: boolean;
  contestedNote?: string | null;
  references?: Array<{
    id: string;
    title: string;
    organization: string;
    url: string;
    year: number;
    claim?: string;
  }>;
  subIngredients?: IngredientCardItem[];
}

function splitCompoundLabel(raw: string): { title: string; details: string | null } {
  const trimmed = raw.replace(/^[*~•\s]+/, '').trim();
  const openIdx = trimmed.indexOf('(');
  if (openIdx <= 0 || !trimmed.endsWith(')')) return { title: trimmed, details: null };
  const head = trimmed.slice(0, openIdx).replace(/^[*~•\s]+/, '').trim();
  const inner = trimmed.slice(openIdx + 1, -1).replace(/~/g, '').trim();
  if (!head || inner.length < 12) return { title: trimmed, details: null };
  // Pretty-format tight commas/parens like "oil(palmolein,sesame oil)" -> "oil (palmolein, sesame oil)"
  const prettyInner = inner
    .replace(/,(?!\s)/g, ', ')
    .replace(/([a-zA-Z0-9])\(/g, '$1 (')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { title: head, details: prettyInner };
}

export function IngredientCard({ item }: { item: IngredientCardItem }) {
  const isUnrecognized = item.status === 'UNRECOGNIZED';
  const hasAiNote = isUnrecognized && Boolean(item.aiSummary);
  const isEverydayFood = item.category === 'FOOD_INGREDIENT';
  const compound = !item.canonicalName ? splitCompoundLabel(item.rawText) : { title: item.canonicalName, details: null };

  const metaParts: string[] = [];
  if (item.functions && item.functions.length > 0) metaParts.push(item.functions.join(', '));
  else if (hasAiNote && item.aiRole) metaParts.push(item.aiRole);
  if (item.percentage !== null && item.percentage !== undefined) metaParts.push(`${item.percentage}%`);

  return (
    <div className="rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="tabular-nums text-xs text-ink-subtle">{String(item.position).padStart(2, '0')}</span>
            <h4 className="font-sans text-sm font-semibold text-ink">
              {compound.title}
            </h4>
            {metaParts.length > 0 ? (
              <span className="text-xs text-ink-subtle">· {metaParts.join(' · ')}</span>
            ) : null}
          </div>
          {compound.details ? (
            <p className="mt-1 pl-6 text-xs leading-relaxed text-ink-muted">
              {compound.details}
            </p>
          ) : null}
          {item.inciName && item.inciName !== item.canonicalName ? (
            <p className="mt-0.5 pl-6 text-[11px] text-ink-subtle">INCI: {item.inciName}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {item.eNumber ? <AdditiveChip code={item.eNumber} riskLevel={item.riskLevel} /> : null}
          {item.isFragranceAllergen ? <Badge tone="caution">Fragrance allergen</Badge> : null}
          {isUnrecognized ? (
            hasAiNote ? (
              <Badge tone="neutral">AI note</Badge>
            ) : (
              <Badge tone="neutral">Not in database yet</Badge>
            )
          ) : !isEverydayFood && !item.eNumber ? (
            <EvidenceBadge grade={item.evidenceGrade} />
          ) : null}
        </div>
      </div>

      {item.description ? (
        <p className="mt-1.5 pl-6 text-xs leading-relaxed text-ink-muted">{item.description}</p>
      ) : hasAiNote ? (
        <p className="mt-1.5 pl-6 text-xs leading-relaxed text-ink-muted">{item.aiSummary}</p>
      ) : isUnrecognized ? (
        <p className="mt-1.5 pl-6 text-xs text-ink-subtle">
          Kept as printed on the pack — no safety record on file yet.
        </p>
      ) : null}

      {item.subIngredients && item.subIngredients.length > 0 ? (
        <p className="mt-2 pl-6 text-xs text-ink-subtle">
          <span className="font-medium text-ink-muted">Contains: </span>
          {item.subIngredients.map((sub) => sub.canonicalName ?? sub.rawText).join(', ')}
        </p>
      ) : null}

      {item.contestedNote ? (
        <p className="mt-2 ml-6 rounded-md border border-caution-border bg-caution-bg px-3 py-1.5 text-xs text-caution-ink">
          Mixed evidence: {item.contestedNote}
        </p>
      ) : null}

      {item.references && item.references.length > 0 ? (
        <ul className="mt-2.5 space-y-1 border-t border-line pl-6 pt-2 text-[11px] text-ink-subtle">
          {item.references.map((r) => {
            const href = safeExternalUrl(r.url);
            return (
              <li key={r.id} className="flex items-start justify-between gap-2">
                <span>
                  <strong className="font-medium text-ink-muted">{r.organization}</strong> ({r.year}) — {r.claim || r.title}
                </span>
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-0.5 text-accent hover:underline"
                  >
                    Source <ExternalLink className="h-3 w-3" />
                  </a>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : hasAiNote ? (
        <p className="mt-2 pl-6 text-[11px] text-ink-subtle">
          General AI explanation — does not affect the score.
        </p>
      ) : !isEverydayFood ? (
        <p className="mt-2 pl-6 text-[11px] italic text-ink-subtle">{NO_REFERENCE_TEXT}</p>
      ) : null}
    </div>
  );
}
