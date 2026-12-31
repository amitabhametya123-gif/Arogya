/**
 * AROGYA — Open Food Facts / Open Beauty Facts Bulk Importer
 *
 * Strictly imports REAL, ODbL-licensed product records (never fabricates data).
 * Retains source ('OFF' | 'OBF'), sourceUrl, CC BY-SA image attribution, and provenance.
 *
 * Usage examples:
 *
 *   1. Stream a downloaded nightly JSONL or JSONL.GZ dump (recommended for large catalogs):
 *      npx tsx scripts/import-openfacts.ts --file=./openfoodfacts-products.jsonl.gz --type=FOOD --country=en:india --limit=5000 --score
 *
 *   2. Polite, rate-limited live batch import via official API v2 search (small starter catalog):
 *      npx tsx scripts/import-openfacts.ts --live --type=FOOD --country=india --pages=2 --page-size=25 --score
 *      npx tsx scripts/import-openfacts.ts --live --type=COSMETIC --country=india --pages=1 --page-size=20 --score
 */
import 'dotenv/config';
import fs from 'node:fs';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { prisma } from '../src/db/prisma.js';
import { upsertExternalProduct } from '../src/modules/products/importer.js';
import { scoreAndPersistProduct } from '../src/modules/scoring/service.js';
import type { ExternalProductDTO } from '../src/integrations/openfoodfacts/index.js';

interface CliOptions {
  file?: string;
  live: boolean;
  type: 'FOOD' | 'COSMETIC';
  country?: string;
  category?: string;
  limit: number;
  pages: number;
  pageSize: number;
  requireComplete: boolean;
  score: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const getVal = (prefix: string) => {
    const arg = argv.find((a) => a.startsWith(`${prefix}=`));
    return arg ? arg.slice(prefix.length + 1).trim() : undefined;
  };

  const typeRaw = (getVal('--type') ?? 'FOOD').toUpperCase();
  if (typeRaw !== 'FOOD' && typeRaw !== 'COSMETIC') {
    throw new Error('--type must be FOOD or COSMETIC');
  }

  return {
    file: getVal('--file'),
    live: argv.includes('--live'),
    type: typeRaw,
    country: getVal('--country'),
    category: getVal('--category'),
    limit: Math.max(1, Number(getVal('--limit') ?? '1000') || 1000),
    pages: Math.max(1, Math.min(20, Number(getVal('--pages') ?? '2') || 2)),
    pageSize: Math.max(1, Math.min(100, Number(getVal('--page-size') ?? '25') || 25)),
    requireComplete: argv.includes('--require-complete'),
    score: argv.includes('--score'),
  };
}

function toNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function normalizeCountryTag(country: string): string {
  const clean = country.toLowerCase().trim();
  return clean.includes(':') ? clean : `en:${clean}`;
}

function mapRawToDto(
  source: 'OFF' | 'OBF',
  baseUrl: string,
  raw: Record<string, unknown>
): ExternalProductDTO | null {
  const code = typeof raw.code === 'string' ? raw.code.trim() : '';
  const name = typeof raw.product_name === 'string' ? raw.product_name.trim() : '';
  if (!code || !name) return null;

  const catParts = Array.isArray(raw.categories)
    ? raw.categories
        .filter((c): c is string => typeof c === 'string')
        .map((c) => c.replace(/^[a-z]{2}:/i, '').replace(/-/g, ' ').trim())
        .filter(Boolean)
    : typeof raw.categories === 'string'
    ? raw.categories
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
    : [];

  const brandRaw = Array.isArray(raw.brands)
    ? raw.brands.find((b): b is string => typeof b === 'string' && b.trim().length > 0)?.trim() ?? null
    : typeof raw.brands === 'string' && raw.brands.trim()
    ? raw.brands.split(',')[0]!.trim()
    : null;
  const brandName = brandRaw ? brandRaw.replace(/^[a-z]{2}:/i, '').trim() : null;

  const labels = Array.isArray(raw.labels_tags)
    ? raw.labels_tags.filter((l): l is string => typeof l === 'string')
    : [];

  const n =
    raw.nutriments && typeof raw.nutriments === 'object'
      ? (raw.nutriments as Record<string, unknown>)
      : null;

  const per = raw.nutrition_data_per === '100ml' ? 'PER_100ML' : 'PER_100G';

  return {
    source,
    sourceId: code,
    sourceUrl: `${baseUrl}/product/${encodeURIComponent(code)}`,
    type: source === 'OFF' ? 'FOOD' : 'COSMETIC',
    name,
    brandName,
    category: catParts[0] ?? (source === 'OFF' ? 'Packaged food' : 'Personal care'),
    subcategory: catParts[1] ?? null,
    quantity: typeof raw.quantity === 'string' && raw.quantity.trim() ? raw.quantity.trim() : null,
    barcode: code,
    countries: Array.isArray(raw.countries_tags)
      ? raw.countries_tags.filter((c): c is string => typeof c === 'string').slice(0, 10)
      : [],
    ingredientsText:
      typeof raw.ingredients_text === 'string' && raw.ingredients_text.trim()
        ? raw.ingredients_text.trim()
        : null,
    imageUrl:
      typeof raw.image_front_url === 'string' && raw.image_front_url.startsWith('http')
        ? raw.image_front_url
        : null,
    imageLicense:
      source === 'OFF'
        ? 'CC BY-SA (Open Food Facts)'
        : 'CC BY-SA (Open Beauty Facts)',
    isOrganicCertified:
      source === 'OFF' && labels.some((l) => l.includes('organic') || l.includes('bio'))
        ? true
        : null,
    nutrition:
      source === 'OFF' && n
        ? {
            basis: per,
            energyKcal: toNum(n['energy-kcal_100g']),
            energyKj: toNum(n['energy-kj_100g']) ?? toNum(n['energy_100g']),
            fat: toNum(n['fat_100g']),
            saturatedFat: toNum(n['saturated-fat_100g']),
            carbs: toNum(n['carbohydrates_100g']),
            sugars: toNum(n['sugars_100g']),
            protein: toNum(n['proteins_100g']),
            fibre: toNum(n['fiber_100g']),
            salt: toNum(n['salt_100g']),
            sodium: toNum(n['sodium_100g']),
            fruitVegLegumePct: toNum(n['fruits-vegetables-nuts-estimate-from-ingredients_100g']),
          }
        : null,
  };
}

function isRecordComplete(dto: ExternalProductDTO): boolean {
  if (dto.type === 'COSMETIC') {
    return Boolean(dto.ingredientsText && dto.ingredientsText.length > 3);
  }
  const n = dto.nutrition;
  const hasCore = Boolean(
    n &&
      (n.energyKcal != null || n.energyKj != null) &&
      n.saturatedFat != null &&
      n.sugars != null &&
      (n.salt != null || n.sodium != null)
  );
  return hasCore && Boolean(dto.ingredientsText && dto.ingredientsText.length > 3);
}

const FIELDS = [
  'code',
  'product_name',
  'brands',
  'categories',
  'quantity',
  'countries_tags',
  'ingredients_text',
  'image_front_url',
  'labels_tags',
  'nutriments',
  'nutrition_data_per',
].join(',');

async function runFileImport(opts: CliOptions) {
  const source = opts.type === 'COSMETIC' ? 'OBF' : 'OFF';
  const baseUrl =
    source === 'OFF'
      ? process.env.OFF_BASE_URL ?? 'https://world.openfoodfacts.org'
      : process.env.OBF_BASE_URL ?? 'https://world.openbeautyfacts.org';

  if (!opts.file || !fs.existsSync(opts.file)) {
    throw new Error(`Dump file not found: ${opts.file}`);
  }

  const countryFilter = opts.country ? normalizeCountryTag(opts.country) : null;
  const fileStream = fs.createReadStream(opts.file);
  const inputStream = opts.file.endsWith('.gz')
    ? fileStream.pipe(zlib.createGunzip())
    : fileStream;

  const rl = readline.createInterface({ input: inputStream, crlfDelay: Infinity });
  let scanned = 0;
  let imported = 0;
  let skipped = 0;

  for await (const line of rl) {
    if (imported >= opts.limit) break;
    if (!line.trim()) continue;
    scanned++;

    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(line) as Record<string, unknown>;
    } catch {
      skipped++;
      continue;
    }

    if (countryFilter) {
      const countries = Array.isArray(raw.countries_tags) ? raw.countries_tags : [];
      if (!countries.includes(countryFilter)) {
        skipped++;
        continue;
      }
    }

    const dto = mapRawToDto(source, baseUrl, raw);
    if (!dto || (opts.requireComplete && !isRecordComplete(dto))) {
      skipped++;
      continue;
    }

    const product = await upsertExternalProduct(dto);
    if (opts.score) {
      await scoreAndPersistProduct(product.id);
    }
    imported++;

    if (imported % 100 === 0) {
      console.log(`Imported ${imported} / scanned ${scanned} (skipped ${skipped})...`);
    }
  }

  console.log(`Done (file mode): imported=${imported}, scanned=${scanned}, skipped=${skipped}`);
}

async function runLiveImport(opts: CliOptions) {
  const source = opts.type === 'COSMETIC' ? 'OBF' : 'OFF';
  const baseUrl =
    source === 'OFF'
      ? process.env.OFF_BASE_URL ?? 'https://world.openfoodfacts.org'
      : process.env.OBF_BASE_URL ?? 'https://world.openbeautyfacts.org';
  const userAgent =
    process.env.OFF_USER_AGENT ??
    'AROGYA/0.1.0 (https://github.com/arogya-app; contact@arogya.example)';

  let imported = 0;
  let skipped = 0;

  for (let page = 1; page <= opts.pages && imported < opts.limit; page++) {
    const params = new URLSearchParams({
      fields: FIELDS,
      page: String(page),
      page_size: String(opts.pageSize),
      sort_by: 'unique_scans_n',
    });
    if (opts.country) {
      params.set('countries_tags_en', opts.country.replace(/^en:/i, '').toLowerCase());
    }
    if (opts.category) {
      params.set('categories_tags_en', opts.category.replace(/^en:/i, '').toLowerCase());
    }

    const url = `${baseUrl}/api/v2/search?${params.toString()}`;
    console.log(`Fetching ${source} page ${page}/${opts.pages}...`);

    const res = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
    });
    if (!res.ok) {
      console.warn(`Stopped early: ${source} HTTP ${res.status}`);
      break;
    }

    const data = (await res.json()) as { products?: Array<Record<string, unknown>> };
    const items = data.products ?? [];
    if (items.length === 0) break;

    for (const raw of items) {
      if (imported >= opts.limit) break;
      const dto = mapRawToDto(source, baseUrl, raw);
      if (!dto || (opts.requireComplete && !isRecordComplete(dto))) {
        skipped++;
        continue;
      }
      const product = await upsertExternalProduct(dto);
      if (opts.score) {
        await scoreAndPersistProduct(product.id);
      }
      imported++;
    }

    // Polite rate-limit pause between search pages (respecting published 10 req/min guideline)
    if (page < opts.pages) {
      await new Promise((resolve) => setTimeout(resolve, 6500));
    }
  }

  console.log(`Done (live mode): source=${source}, imported=${imported}, skipped=${skipped}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.file && !opts.live) {
    console.error('Specify either --file=<path.jsonl[.gz]> or --live');
    process.exit(1);
  }
  if (opts.file) {
    await runFileImport(opts);
  } else {
    await runLiveImport(opts);
  }
}

main()
  .catch((err) => {
    console.error('Import failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
