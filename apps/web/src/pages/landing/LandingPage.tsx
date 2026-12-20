import { motion } from 'framer-motion';
import {
  Camera,
  CheckCircle2,
  FileSearch,
  FlaskConical,
  Lock,
  ScanText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card } from '../../components/ui/index.js';
import { DisclaimerBanner, RatingBadge, ScoreRing } from '../../components/domain/ScorePrimitives.js';

export function LandingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:py-16">
      {/* Hero */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="text-center"
      >
        <Badge tone="mint" className="mb-4">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Photo-first food &amp; cosmetic intelligence
        </Badge>
        <h1 className="mx-auto max-w-3xl font-display text-4xl font-semibold leading-tight text-forest-900 sm:text-5xl">
          Know What You Consume. Choose What Is Better.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
          Photograph any product pack or ingredient label—even regional and unlisted items without barcodes. AROGYA reads the text, checks verified references, and explains transparent scores out of 100.
        </p>

        {/* Two visually dominant primary actions */}
        <div className="mx-auto mt-10 grid max-w-3xl gap-5 sm:grid-cols-2">
          <Link
            to="/app/scan/product"
            className="group flex flex-col items-start rounded-tile bg-forest-700 p-7 text-left text-white shadow-elevated transition-transform duration-150 hover:-translate-y-0.5 hover:bg-forest-900"
          >
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="font-display text-2xl font-semibold">Scan Product Photo</h2>
            <p className="mt-1.5 text-sm text-white/85">
              Snap the front pack to find matching candidates, nutrition facts, additives, and better alternatives.
            </p>
            <span className="mt-5 inline-flex items-center text-sm font-medium text-mint-300 group-hover:underline">
              Start product scan →
            </span>
          </Link>

          <Link
            to="/app/scan/ingredients"
            className="group flex flex-col items-start rounded-tile border border-forest-700/25 bg-white p-7 text-left text-forest-900 shadow-elevated transition-transform duration-150 hover:-translate-y-0.5 hover:border-forest-700"
          >
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-mint-50 text-forest-700">
              <ScanText className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="font-display text-2xl font-semibold">Scan Ingredients Photo</h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Read any ingredient list or FSSAI nutrition panel directly—review extracted text before scoring.
            </p>
            <span className="mt-5 inline-flex items-center text-sm font-medium text-forest-700 group-hover:underline">
              Start ingredient scan →
            </span>
          </Link>
        </div>
      </motion.section>

      {/* How it works */}
      <section className="mt-20">
        <div className="text-center">
          <h2 className="font-display text-3xl font-semibold text-forest-900">How AROGYA Works</h2>
          <p className="mt-2 text-sm text-ink-muted">Built for accuracy first—you always confirm before analysis runs.</p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { step: '01', title: 'Capture clearly', desc: 'Take 1–5 photos with live blur and lighting feedback.' },
            { step: '02', title: 'Read & confirm', desc: 'Review extracted label text or confirm the matched product.' },
            { step: '03', title: 'Evidence check', desc: 'Map E/INS codes & INCI names to EFSA, SCCS, CIR & IARC refs.' },
            { step: '04', title: 'Transparent score', desc: 'Inspect every sub-score, data completeness, and alternatives.' },
          ].map((item) => (
            <Card key={item.step} className="p-5">
              <span className="font-display text-2xl font-semibold text-mint-500">{item.step}</span>
              <h3 className="mt-2 text-base font-semibold text-ink">{item.title}</h3>
              <p className="mt-1 text-sm text-ink-muted">{item.desc}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Clearly labeled Example Analysis demonstration */}
      <section className="mt-20">
        <Card className="overflow-hidden border-mint-300/60 bg-white p-6 sm:p-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <Badge tone="caution">Illustrative example only — not a live product result</Badge>
              <h2 className="mt-2 font-display text-2xl font-semibold text-forest-900">
                What a transparent AROGYA report looks like
              </h2>
            </div>
            <RatingBadge rating="GOOD" />
          </div>

          <div className="mt-6 grid items-center gap-6 md:grid-cols-[auto_1fr]">
            <div className="flex justify-center">
              <ScoreRing score={68} rating="GOOD" size={140} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-line bg-canvas p-4">
                <p className="text-xs text-ink-muted">Nutritional quality (60%)</p>
                <p className="mt-1 font-display text-2xl font-semibold text-forest-900">62/100</p>
                <p className="mt-1 text-[11px] text-ink-subtle">Basis: Nutri-Score 2023</p>
              </div>
              <div className="rounded-2xl border border-line bg-canvas p-4">
                <p className="text-xs text-ink-muted">Additives (30%)</p>
                <p className="mt-1 font-display text-2xl font-semibold text-forest-900">82/100</p>
                <p className="mt-1 text-[11px] text-ink-subtle">1 low-concern additive</p>
              </div>
              <div className="rounded-2xl border border-line bg-canvas p-4">
                <p className="text-xs text-ink-muted">Data completeness</p>
                <p className="mt-1 font-display text-2xl font-semibold text-forest-900">100%</p>
                <p className="mt-1 text-[11px] text-ink-subtle">Provenance tagged</p>
              </div>
            </div>
          </div>
          <DisclaimerBanner className="mt-6" />
        </Card>
      </section>

      {/* Food & Cosmetic pillars */}
      <section className="mt-20 grid gap-5 md:grid-cols-2">
        <Card className="p-6">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-mint-50 text-forest-700">
            <FileSearch className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="font-display text-xl font-semibold text-forest-900">Food &amp; FSSAI Labels</h3>
          <ul className="mt-3 space-y-2 text-sm text-ink-muted">
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" /> Per-100 g/ml and per-serving charts with provenance tags</li>
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" /> E-number and Indian INS additive mapping with source citations</li>
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" /> Allergen, vegetarian, vegan &amp; diabetic-friendly highlight flags</li>
          </ul>
        </Card>
        <Card className="p-6">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-mint-50 text-forest-700">
            <FlaskConical className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="font-display text-xl font-semibold text-forest-900">Cosmetics &amp; INCI Safety</h3>
          <ul className="mt-3 space-y-2 text-sm text-ink-muted">
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" /> Separate scoring methodology—never mixes food nutrition logic</li>
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" /> Leave-on vs rinse-off exposure weighting &amp; position proxy</li>
            <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" /> Fragrance allergens &amp; EU / BIS / CDSCO restriction notes</li>
          </ul>
        </Card>
      </section>

      {/* Why AROGYA */}
      <section className="mt-20 grid gap-5 sm:grid-cols-3">
        {[
          { icon: ShieldCheck, title: 'Zero fabricated data', desc: 'Missing values are never guessed. Estimates are excluded from scores unless you opt in.' },
          { icon: CheckCircle2, title: 'Evidence-linked', desc: 'Every concern points to documented organizations (EFSA, IARC, SCCS, CIR) or says “No reference on file”.' },
          { icon: Lock, title: 'Privacy-first', desc: 'Optional zero image retention, full JSON export, EXIF stripping, and one-click account deletion.' },
        ].map(({ icon: Icon, title, desc }) => (
          <div key={title} className="rounded-card border border-line bg-white/70 p-5">
            <Icon className="h-5 w-5 text-forest-700" aria-hidden="true" />
            <h3 className="mt-3 text-base font-semibold text-ink">{title}</h3>
            <p className="mt-1 text-sm text-ink-muted">{desc}</p>
          </div>
        ))}
      </section>

      <div className="mt-14 text-center">
        <Link to="/register">
          <Button size="lg">Create your free AROGYA account</Button>
        </Link>
      </div>
    </div>
  );
}
