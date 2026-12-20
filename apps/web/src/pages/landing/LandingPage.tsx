import {
  ArrowRight,
  Camera,
  Check,
  FileSearch,
  FlaskConical,
  Lock,
  ScanText,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/index.js';
import { DisclaimerBanner, RatingBadge, ScoreRing } from '../../components/domain/ScorePrimitives.js';

export function LandingPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:px-6 sm:pt-16">
      {/* Asymmetric Editorial Hero */}
      <section className="grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            Built for Indian food &amp; personal care labels
          </p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.08] tracking-tight text-ink sm:text-[52px]">
            Know what is inside every pack before you buy it.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-muted">
            Photograph any front pack or FSSAI ingredient label — even regional brands without barcodes. AROGYA reads the nutrition panel, checks additives and allergens, and scores products out of 100 with clear reasons.
          </p>

          {/* Two primary scan actions */}
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            <Link
              to="/app/scan/product"
              className="group flex flex-col justify-between rounded-card bg-forest-700 p-5 text-left text-white transition-colors hover:bg-forest-800"
            >
              <div className="flex items-center justify-between">
                <Camera className="h-5 w-5 text-white/90" aria-hidden="true" />
                <ArrowRight className="h-4 w-4 text-white/75 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
              <div className="mt-5">
                <h2 className="text-base font-semibold">Scan Product Photo</h2>
                <p className="mt-1 text-xs leading-relaxed text-white/80">
                  Match a front pack to nutrition facts, scores, and swaps.
                </p>
              </div>
            </Link>

            <Link
              to="/app/scan/ingredients"
              className="group flex flex-col justify-between rounded-card border border-line-strong bg-surface p-5 text-left text-ink transition-colors hover:border-accent"
            >
              <div className="flex items-center justify-between">
                <ScanText className="h-5 w-5 text-accent" aria-hidden="true" />
                <ArrowRight className="h-4 w-4 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />
              </div>
              <div className="mt-5">
                <h2 className="text-base font-semibold">Scan Ingredients Photo</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Read any back-of-pack list &amp; FSSAI nutrition table directly.
                </p>
              </div>
            </Link>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-subtle">
            <span>Works with INS &amp; E-numbers</span>
            <span aria-hidden="true">·</span>
            <span>No barcode required</span>
            <span aria-hidden="true">·</span>
            <span>Food &amp; cosmetic scoring</span>
          </div>
        </div>

        {/* Restrained Editorial Sample Report */}
        <div className="rounded-card border border-line bg-surface p-6 sm:p-7">
          <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
                Illustrative example only — not a live product result
              </p>
              <h2 className="mt-1 font-display text-xl font-semibold text-ink">
                Sample Label Breakdown
              </h2>
            </div>
            <RatingBadge rating="GOOD" size="sm" />
          </div>

          <div className="flex flex-col items-center gap-6 py-6 sm:flex-row">
            <ScoreRing score={68} rating="GOOD" size={124} />
            <div className="w-full flex-1 divide-y divide-line text-sm">
              <div className="flex items-center justify-between py-2">
                <span className="text-ink-muted">Nutrition quality</span>
                <span className="tabular-nums font-semibold text-ink">62/100</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-ink-muted">Additives check</span>
                <span className="tabular-nums font-semibold text-ink">82/100</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-ink-muted">Data completeness</span>
                <span className="tabular-nums font-semibold text-ink">100%</span>
              </div>
            </div>
          </div>

          <DisclaimerBanner />
        </div>
      </section>

      {/* Hairline-divided Workflow */}
      <section className="mt-20 border-t border-line pt-14">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
            How a scan works
          </h2>
          <p className="mt-2 text-sm text-ink-muted">
            You review what was read before any score is calculated.
          </p>
        </div>

        <ol className="mt-8 grid gap-x-8 gap-y-6 border-t border-line pt-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { step: '01', title: 'Snap the pack', desc: 'Upload 1–5 clear photos of the front, ingredients, or nutrition table.' },
            { step: '02', title: 'Review the text', desc: 'Marketing slogans are stripped so only ingredients and numbers remain.' },
            { step: '03', title: 'Check references', desc: 'INS / E-codes and INCI items are checked against EFSA, IARC, SCCS & CIR.' },
            { step: '04', title: 'See the verdict', desc: 'Get a plain-English breakdown, score out of 100, and daily-use context.' },
          ].map((item) => (
            <li key={item.step} className="space-y-1.5">
              <span className="tabular-nums font-mono text-xs font-medium text-accent">{item.step}</span>
              <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
              <p className="text-sm leading-relaxed text-ink-muted">{item.desc}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Food & Cosmetics — Two quiet editorial columns */}
      <section className="mt-16 grid gap-10 border-t border-line pt-14 md:grid-cols-2">
        <div>
          <div className="flex items-center gap-2.5 text-ink">
            <FileSearch className="h-4 w-4 text-accent" aria-hidden="true" />
            <h3 className="font-display text-xl font-semibold">Food &amp; FSSAI labels</h3>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm text-ink-muted">
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Per-100 g/ml and per-serving nutrition breakdown with clear units
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Indian INS codes and E-numbers explained in plain language
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Jaivik Bharat / India Organic, allergen, veg &amp; vegan flags
            </li>
          </ul>
        </div>

        <div>
          <div className="flex items-center gap-2.5 text-ink">
            <FlaskConical className="h-4 w-4 text-accent" aria-hidden="true" />
            <h3 className="font-display text-xl font-semibold">Cosmetics &amp; INCI safety</h3>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm text-ink-muted">
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Separate scoring logic designed for skincare and personal care
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Leave-on vs rinse-off weighting based on ingredient order
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Fragrance allergen highlights and EU / BIS / CDSCO notes
            </li>
          </ul>
        </div>
      </section>

      {/* Trust strip */}
      <section className="mt-16 grid gap-8 border-t border-line pt-12 sm:grid-cols-3">
        {[
          { icon: ShieldCheck, title: 'No guessed numbers', desc: 'Missing nutrition values stay blank instead of being invented.' },
          { icon: Check, title: 'Honest sourcing', desc: 'Items without a verified safety reference are clearly marked.' },
          { icon: Lock, title: 'Private by default', desc: 'EXIF stripping, optional zero photo retention, and full data export.' },
        ].map(({ icon: Icon, title, desc }) => (
          <div key={title} className="space-y-1.5">
            <div className="flex items-center gap-2 text-ink">
              <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold">{title}</h3>
            </div>
            <p className="text-sm leading-relaxed text-ink-muted">{desc}</p>
          </div>
        ))}
      </section>

      {/* Bottom CTA */}
      <section className="mt-16 flex flex-col items-start justify-between gap-4 rounded-card border border-line bg-surface p-6 sm:flex-row sm:items-center sm:p-8">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">
            Start scanning your pantry and shelf
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Create a free account to save scan history, favorites, and comparisons.
          </p>
        </div>
        <Link to="/register" className="shrink-0">
          <Button size="lg">Create free account</Button>
        </Link>
      </section>
    </div>
  );
}
