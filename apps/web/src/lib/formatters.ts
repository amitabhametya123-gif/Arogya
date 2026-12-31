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
