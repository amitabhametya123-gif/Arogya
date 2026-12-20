import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(val: number | null | undefined, digits = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return Number(val.toFixed(digits)).toString();
}

export function formatDate(input: string | Date): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function pickPer100Nutrition<T extends { basis: string }>(
  list: T[] | undefined
): T | undefined {
  if (!list || list.length === 0) return undefined;
  return (
    list.find((n) => n.basis === 'PER_100G') ??
    list.find((n) => n.basis === 'PER_100ML') ??
    list[0]
  );
}

export function formatProvenanceLabel(tag?: string | null): string {
  switch (tag) {
    case 'database':
      return 'Verified DB';
    case 'label_ocr_confirmed':
      return 'Label OCR confirmed';
    case 'user_entered':
      return 'User entered';
    case 'estimate':
      return 'Estimate';
    default:
      return 'Source recorded';
  }
}
