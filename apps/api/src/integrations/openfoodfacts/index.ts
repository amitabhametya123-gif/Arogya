import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { withRetry } from '../resilience.js';

export interface ExternalProductDTO {
  source: 'OFF' | 'OBF';
  sourceId: string;
  sourceUrl: string;
  type: 'FOOD' | 'COSMETIC';
  name: string;
  brandName: string | null;
  category: string;
  subcategory: string | null;
  quantity: string | null;
  barcode: string;
  countries: string[];
  ingredientsText: string | null;
  imageUrl: string | null;
  imageLicense: string;
  isOrganicCertified: boolean | null;
  nutrition: {
    basis: 'PER_100G' | 'PER_100ML';
    energyKcal: number | null;
    energyKj: number | null;
    fat: number | null;
    saturatedFat: number | null;
    carbs: number | null;
    sugars: number | null;
    protein: number | null;
    fibre: number | null;
    salt: number | null;
    sodium: number | null;
    fruitVegLegumePct: number | null;
  } | null;
}

class SlidingWindowLimiter {
  private timestamps: number[] = [];

  constructor(private readonly maxPerMinute: number) {}

  tryConsume(): boolean {
    const now = Date.now();
    this.timestamps = this.timestamps.filter((t) => now - t < 60_000);
    if (this.timestamps.length >= this.maxPerMinute) return false;
    this.timestamps.push(now);
    return true;
  }
}

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const FIELDS = [
  'code',
  'product_name',
  'brands',
  'categories',
  'categories_tags',
  'quantity',
  'countries_tags',
  'ingredients_text',
  'image_front_url',
  'labels_tags',
  'nutriments',
  'nutrition_data_per',
].join(',');

function safeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function toNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function mapProduct(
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
        .map((c) => c.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').trim())
        .filter(Boolean)
    : typeof raw.categories === 'string'
    ? raw.categories
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
    : [];

  const brandNameRaw = Array.isArray(raw.brands)
    ? raw.brands.find((b): b is string => typeof b === 'string' && b.trim().length > 0)?.trim() ?? null
    : typeof raw.brands === 'string' && raw.brands.trim()
    ? raw.brands.split(',')[0]!.trim()
    : null;
  const brandName = brandNameRaw ? brandNameRaw.replace(/^[a-z]{2}:/i, '').trim() : null;

  const labels = Array.isArray(raw.labels_tags)
    ? raw.labels_tags.filter((l): l is string => typeof l === 'string')
    : [];
  const isOrganic =
    source === 'OFF'
      ? labels.some((l) => l.includes('organic') || l.includes('bio'))
        ? true
        : null
      : null;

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
    imageUrl: safeHttpsUrl(raw.image_front_url),
    imageLicense: 'CC BY-SA (Open Food/Beauty Facts)',
    isOrganicCertified: isOrganic,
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

export class OpenFactsClient {
  private readonly searchLimiter: SlidingWindowLimiter;
  private readonly readLimiter: SlidingWindowLimiter;
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly cacheTtlMs = 15 * 60 * 1000;

  constructor(
    private readonly source: 'OFF' | 'OBF',
    private readonly baseUrl: string,
    private readonly userAgent: string,
    searchRpm: number,
    readRpm: number
  ) {
    this.searchLimiter = new SlidingWindowLimiter(searchRpm);
    this.readLimiter = new SlidingWindowLimiter(readRpm);
  }

  private getCached<T>(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  private setCached<T>(key: string, value: T): void {
    if (this.cache.size > 500) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + this.cacheTtlMs });
  }

  async getProductByBarcode(barcode: string): Promise<ExternalProductDTO | null> {
    const clean = barcode.replace(/[^0-9]/g, '');
    if (!clean) return null;

    const cacheKey = `barcode:${clean}`;
    const cached = this.getCached<ExternalProductDTO | null>(cacheKey);
    if (cached !== undefined) return cached;

    if (!this.readLimiter.tryConsume()) {
      logger.warn({ source: this.source }, 'OpenFacts read rate limit hit');
      return null;
    }

    const url = `${this.baseUrl}/api/v2/product/${encodeURIComponent(clean)}.json?fields=${FIELDS}`;
    try {
      const data = await withRetry(
        async () => {
          const res = await fetch(url, {
            headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
            signal: AbortSignal.timeout(7500),
          });
          if (res.status === 404) return null;
          if (!res.ok) throw new Error(`${this.source} HTTP ${res.status}`);
          return (await res.json()) as { status?: number; product?: Record<string, unknown> };
        },
        `${this.source}:barcode`,
        { timeoutMs: 8000, retries: 1 }
      );
      const mapped = data?.status === 1 && data.product ? mapProduct(this.source, this.baseUrl, data.product) : null;
      this.setCached(cacheKey, mapped);
      return mapped;
    } catch (err) {
      logger.warn({ err, source: this.source, barcode: clean }, 'OpenFacts barcode lookup failed');
      return null;
    }
  }

  async searchProducts(query: string, pageSize = 10): Promise<ExternalProductDTO[]> {
    const q = query.trim();
    if (!q) return [];

    const cacheKey = `search:${q.toLowerCase()}:${pageSize}`;
    const cached = this.getCached<ExternalProductDTO[]>(cacheKey);
    if (cached !== undefined) return cached;

    if (!this.searchLimiter.tryConsume()) {
      logger.warn({ source: this.source }, 'OpenFacts search rate limit hit');
      return [];
    }

    const size = Math.min(20, pageSize);
    const results: ExternalProductDTO[] = [];

    try {
      // Use official Search-a-licious API for Open Food Facts (much more reliable than legacy cgi/search.pl)
      if (this.source === 'OFF') {
        const salUrl = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=${size}&fields=${FIELDS}`;
        const data = await withRetry(
          async () => {
            const res = await fetch(salUrl, {
              headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
              signal: AbortSignal.timeout(7500),
            });
            if (!res.ok) throw new Error(`OFF Search-a-licious HTTP ${res.status}`);
            return (await res.json()) as { hits?: Array<Record<string, unknown>> };
          },
          'OFF:search-a-licious',
          { timeoutMs: 8000, retries: 1 }
        );

        for (const hit of data.hits ?? []) {
          const mapped = mapProduct(this.source, this.baseUrl, hit);
          if (!mapped) continue;
          // Search-a-licious omits detailed nutrition/ingredients on some hits — hydrate via v2 if barcode exists
          if (!mapped.nutrition && results.length < 5) {
            const hydrated = await this.getProductByBarcode(mapped.barcode);
            results.push(hydrated ?? mapped);
          } else {
            results.push(mapped);
          }
        }
        this.setCached(cacheKey, results);
        return results;
      }

      // Open Beauty Facts search fallback
      const url = `${this.baseUrl}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=${size}&fields=${FIELDS}`;
      const data = await withRetry(
        async () => {
          const res = await fetch(url, {
            headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
            signal: AbortSignal.timeout(7500),
          });
          if (!res.ok) throw new Error(`${this.source} search HTTP ${res.status}`);
          return (await res.json()) as { products?: Array<Record<string, unknown>> };
        },
        `${this.source}:search`,
        { timeoutMs: 8000, retries: 1 }
      );

      for (const raw of data.products ?? []) {
        const mapped = mapProduct(this.source, this.baseUrl, raw);
        if (mapped) results.push(mapped);
      }
      this.setCached(cacheKey, results);
      return results;
    } catch (err) {
      logger.warn({ err, source: this.source, query: q }, 'OpenFacts search failed');
      return [];
    }
  }
}

export const openFoodFactsClient = new OpenFactsClient(
  'OFF',
  env.OFF_BASE_URL,
  env.OFF_USER_AGENT,
  env.OFF_SEARCH_RPM,
  env.OFF_READ_RPM
);

export const openBeautyFactsClient = new OpenFactsClient(
  'OBF',
  env.OBF_BASE_URL,
  env.OFF_USER_AGENT,
  env.OFF_SEARCH_RPM,
  env.OFF_READ_RPM
);
