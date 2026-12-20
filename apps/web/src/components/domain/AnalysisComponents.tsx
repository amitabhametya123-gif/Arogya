import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  ShieldCheck,
} from 'lucide-react';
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
    <Card className="p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
        {isPos ? (
          <CheckCircle2 className="h-4 w-4 text-forest-700" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-4 w-4 text-danger" aria-hidden="true" />
        )}
        {title}
      </h3>
      <ul className="space-y-2.5">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-start justify-between gap-3 rounded-xl border border-line bg-canvas/60 p-3"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-ink">{item.label}</span>
                {item.tag ? (
                  <Badge tone={item.tag === 'HIGH' || item.tag === 'BANNED' ? 'danger' : 'caution'}>
                    {item.tag}
                  </Badge>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-ink-muted">{item.detail}</p>
              {item.source ? (
                <p className="mt-1 text-[11px] text-ink-subtle">Source: {item.source}</p>
              ) : null}
            </div>
            <span
              className={cn(
                'shrink-0 text-xs font-semibold',
                isPos ? 'text-forest-700' : 'text-danger-ink'
              )}
            >
              {item.impact > 0 ? `+${item.impact}` : item.impact}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function EvidenceBadge({ grade }: { grade?: string | null }) {
  const g = (grade ?? 'NONE').toUpperCase();
  const tone =
    g === 'STRONG' ? 'mint' : g === 'LIMITED' ? 'caution' : g === 'CONFLICTING' ? 'caution' : 'neutral';
  const label =
    g === 'STRONG'
      ? 'Strong evidence'
      : g === 'LIMITED'
      ? 'Limited evidence'
      : g === 'CONFLICTING'
      ? 'Debated / conflicting'
      : 'No evidence grade';
  return (
    <Badge tone={tone}>
      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
      {label}
    </Badge>
  );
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
    risk === 'HIGH'
      ? 'danger'
      : risk === 'MODERATE'
      ? 'caution'
      : risk === 'LOW'
      ? 'caution'
      : risk === 'NONE'
      ? 'mint'
      : 'neutral';
  return (
    <Badge tone={tone}>
      <FlaskConical className="h-3 w-3" aria-hidden="true" />
      {code} · {risk}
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
      ? '#D6D4CA'
      : invertGood
      ? pct >= 15
        ? '#1F5D3A'
        : '#4DAA7A'
      : pct >= 30
      ? '#D64545'
      : pct >= 15
      ? '#F2C94C'
      : '#4DAA7A';

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-2">
          <span className="font-medium text-ink">{label}</span>
          {provenance ? (
            <Badge tone={provenance === 'estimate' ? 'caution' : 'neutral'} className="text-[10px]">
              {formatProvenanceLabel(provenance)}
            </Badge>
          ) : null}
        </div>
        <span className="font-semibold text-ink">
          {value != null ? `${formatNumber(value)} ${unit}` : 'Not declared'}
          {pct !== null ? <span className="ml-1.5 text-xs font-normal text-ink-muted">({pct}% RI)</span> : null}
        </span>
      </div>
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-[#ECEAE2]"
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
    { name: 'Carbs', value: carbs ?? 0, color: '#A8E0C0' },
    { name: 'Fat', value: fat ?? 0, color: '#F2C94C' },
    { name: 'Protein', value: protein ?? 0, color: '#1F5D3A' },
    { name: 'Fibre', value: fibre ?? 0, color: '#4DAA7A' },
  ].filter((d) => d.value > 0);

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-line text-xs text-ink-muted">
        Not enough macronutrient values to chart.
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <div className="h-44 w-44 shrink-0" role="img" aria-label="Macronutrient breakdown chart">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={3}>
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip formatter={(val: number) => `${val} g`} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1.5 text-sm">
        {data.map((entry) => (
          <li key={entry.name} className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: entry.color }} />
            <span className="text-ink-muted">{entry.name}:</span>
            <span className="font-semibold text-ink">{formatNumber(entry.value)} g</span>
          </li>
        ))}
      </ul>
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
}

export function IngredientCard({ item }: { item: IngredientCardItem }) {
  const isUnrecognized = item.status === 'UNRECOGNIZED';
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-ink-subtle">#{item.position}</span>
            <h4 className="text-base font-semibold text-ink">
              {item.canonicalName ?? item.rawText}
            </h4>
            {item.percentage !== null && item.percentage !== undefined ? (
              <Badge tone="neutral">{item.percentage}%</Badge>
            ) : null}
            {isUnrecognized ? (
              <Badge tone="caution">UNRECOGNIZED</Badge>
            ) : null}
            {item.eNumber ? (
              <AdditiveChip code={item.eNumber} riskLevel={item.riskLevel} />
            ) : null}
            {item.isFragranceAllergen ? (
              <Badge tone="caution">Fragrance allergen</Badge>
            ) : null}
          </div>
          {item.inciName && item.inciName !== item.canonicalName ? (
            <p className="mt-0.5 text-xs text-ink-subtle">INCI: {item.inciName}</p>
          ) : null}
          {item.rawText && item.canonicalName && item.rawText.toLowerCase() !== item.canonicalName.toLowerCase() ? (
            <p className="mt-0.5 text-xs text-ink-subtle">Label text: “{item.rawText}”</p>
          ) : null}
        </div>
        {!isUnrecognized ? <EvidenceBadge grade={item.evidenceGrade} /> : null}
      </div>

      {item.functions && item.functions.length > 0 ? (
        <p className="mt-2 text-xs font-medium text-forest-700">
          Role: {item.functions.join(', ')}
        </p>
      ) : null}

      {item.description ? (
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{item.description}</p>
      ) : isUnrecognized ? (
        <p className="mt-1.5 text-sm text-ink-muted">
          This item is not yet in our verified knowledge base. It is retained as read from the label rather than guessed or dropped.
        </p>
      ) : null}

      {item.contestedNote ? (
        <p className="mt-2 rounded-xl border border-caution/60 bg-caution-bg px-3 py-2 text-xs text-caution-ink">
          Debated evidence: {item.contestedNote}
        </p>
      ) : null}

      <div className="mt-3 border-t border-line pt-2.5 text-xs text-ink-muted">
        {item.references && item.references.length > 0 ? (
          <ul className="space-y-1">
            {item.references.map((r) => {
              const href = safeExternalUrl(r.url);
              return (
                <li key={r.id} className="flex items-start justify-between gap-2">
                  <span>
                    <strong>{r.organization}</strong> ({r.year}): {r.claim || r.title}
                  </span>
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-0.5 text-forest-700 hover:underline"
                    >
                      Source <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <span className="italic text-ink-subtle">{NO_REFERENCE_TEXT}</span>
        )}
      </div>
    </Card>
  );
}
