/** News of the help center (ADR-172): newest first, readable dates, «Nuevo» for the recent ones. */

export const NEWS_RECENT_DAYS = 14;

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** `2026-12-20` → «20 de diciembre de 2026»; `2026-12` → «diciembre de 2026»; else as is. */
export function newsDateLabel(date: string | null): string | null {
  if (!date) return null;
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(date);
  if (!match) return date;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return date;
  return match[3] ? `${Number(match[3])} de ${month} de ${match[1]}` : `${month} de ${match[1]}`;
}

/** Newest first; a month without a day counts as its last day; undated ones go last. */
export function sortNews<T extends { date: string | null }>(items: T[]): T[] {
  const key = (date: string | null) => (date ? (date.length === 7 ? `${date}-31` : date) : '');
  return [...items].sort((a, b) => key(b.date).localeCompare(key(a.date)));
}

/** Published within the last `NEWS_RECENT_DAYS` days of `today` (YYYY-MM-DD). */
export function isRecentNews(date: string | null, today: string): boolean {
  if (!date || date.length < 10) return false;
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000;
  return days >= 0 && days <= NEWS_RECENT_DAYS;
}
