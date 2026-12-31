export type DbProductSourceKey = 'openfoodfacts' | 'openbeautyfacts' | 'user_photo' | 'admin';
export type ProductSourceEnum = 'OFF' | 'OBF' | 'USER' | 'ADMIN';
export type LookupOrigin = 'database' | 'openfoodfacts' | 'openbeautyfacts' | 'user_photo';

export interface ProductSourceInfo {
  key: DbProductSourceKey;
  label: string;
  verified: boolean;
  lookupOrigin: LookupOrigin;
  url: string | null;
  license: string;
}

const SOURCE_META: Record<
  ProductSourceEnum,
  { key: DbProductSourceKey; label: string; license: string; defaultUrl: string | null }
> = {
  OFF: {
    key: 'openfoodfacts',
    label: 'Open Food Facts',
    license: 'ODbL 1.0 / DbCL 1.0 / Images CC BY-SA',
    defaultUrl: 'https://world.openfoodfacts.org',
  },
  OBF: {
    key: 'openbeautyfacts',
    label: 'Open Beauty Facts',
    license: 'ODbL 1.0 / DbCL 1.0 / Images CC BY-SA',
    defaultUrl: 'https://world.openbeautyfacts.org',
  },
  USER: {
    key: 'user_photo',
    label: 'User-uploaded photo',
    license: 'User-contributed label photo (unverified)',
    defaultUrl: null,
  },
  ADMIN: {
    key: 'admin',
    label: 'AROGYA Admin',
    license: 'Curated by AROGYA',
    defaultUrl: null,
  },
};

export function formatSourceKey(source: ProductSourceEnum): DbProductSourceKey {
  return SOURCE_META[source]?.key ?? 'user_photo';
}

export function formatSourceLabel(source: ProductSourceEnum): string {
  return SOURCE_META[source]?.label ?? source;
}

export function buildProductSourceInfo(
  product: {
    source: ProductSourceEnum;
    verified?: boolean | null;
    verificationStatus?: string | null;
    sourceUrl?: string | null;
  },
  lookupOrigin: LookupOrigin = 'database'
): ProductSourceInfo {
  const meta = SOURCE_META[product.source] ?? SOURCE_META.USER;
  const verified =
    typeof product.verified === 'boolean'
      ? product.verified
      : product.verificationStatus === 'VERIFIED';
  return {
    key: meta.key,
    label: meta.label,
    verified,
    lookupOrigin,
    url: product.sourceUrl ?? meta.defaultUrl,
    license: meta.license,
  };
}

/**
 * Normalizes a barcode string to digits only if it matches standard retail lengths (8-14 digits).
 */
export function normalizeBarcode(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length < 8 || digits.length > 14) return null;
  return digits;
}

/**
 * Validates GS1 mod-10 check digit for EAN-8, UPC-A (12), EAN-13, and GTIN-14 barcodes.
 */
export function isValidGs1CheckDigit(barcode: string): boolean {
  if (!/^\d{8,14}$/.test(barcode)) return false;
  if (![8, 12, 13, 14].includes(barcode.length)) return false;
  const digits = barcode.split('').map(Number);
  const checkDigit = digits.pop()!;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const posFromRight = digits.length - i;
    const weight = posFromRight % 2 === 1 ? 3 : 1;
    sum += digits[i]! * weight;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === checkDigit;
}

/**
 * Extracts plausible retail barcode candidates (8-14 digits) from raw OCR text,
 * prioritizing barcodes that pass the GS1 mod-10 check digit.
 */
export function extractBarcodesFromText(text: string): string[] {
  if (!text) return [];
  const candidates = new Set<string>();

  // Match contiguous 8-14 digit numbers or space/dash-grouped EAN/UPC strings
  const pattern = /\b(?:\d[\s-]?){8,14}\b/g;
  const matches = text.match(pattern) ?? [];
  for (const m of matches) {
    const clean = m.replace(/[^0-9]/g, '');
    if (clean.length >= 8 && clean.length <= 14) {
      candidates.add(clean);
    }
  }

  return Array.from(candidates).sort((a, b) => {
    const validA = isValidGs1CheckDigit(a) ? 1 : 0;
    const validB = isValidGs1CheckDigit(b) ? 1 : 0;
    if (validA !== validB) return validB - validA;
    // Prefer EAN-13 / UPC-A lengths
    const prefA = a.length === 13 || a.length === 12 ? 1 : 0;
    const prefB = b.length === 13 || b.length === 12 ? 1 : 0;
    return prefB - prefA;
  });
}
