export type Language = 'en' | 'ne';

export function normalizeLanguage(value: unknown): Language | null {
  if (value === 'en') return 'en';
  if (value === 'ne' || value === 'np') return 'ne';
  return null;
}

export function translateText(language: Language, english: string, nepali: string): string {
  return language === 'en' ? english : nepali;
}

export function formatLocalizedNumber(
  value: number,
  language: Language,
  options?: Intl.NumberFormatOptions,
): string {
  if (!Number.isFinite(value)) return '—';
  const locale = language === 'ne' ? 'ne-NP' : 'en-US';
  return new Intl.NumberFormat(locale, options).format(value);
}

export function formatLocalizedPrice(
  amount: number,
  language: Language,
  options?: { maximumFractionDigits?: number; minimumFractionDigits?: number },
): string {
  if (!Number.isFinite(amount)) return '—';
  const formatted = formatLocalizedNumber(amount, language, {
    maximumFractionDigits: options?.maximumFractionDigits ?? 2,
    minimumFractionDigits: options?.minimumFractionDigits ?? 0,
  });
  return language === 'ne' ? `रु ${formatted}` : `Rs ${formatted}`;
}

export function formatLocalizedDate(
  isoDate: string,
  language: Language,
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' },
): string {
  const parsed = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00.000Z` : isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  const locale = language === 'ne' ? 'ne-NP' : 'en-US';
  return new Intl.DateTimeFormat(locale, options).format(parsed);
}
