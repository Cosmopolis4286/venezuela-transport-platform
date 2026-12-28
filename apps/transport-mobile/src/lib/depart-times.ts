import { DEFAULT_LOCALE, type Locale } from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';

/**
 * Quick choices for "Voy saliendo" (ADR-056): now and in 10, 20, 30, 45 and 60 minutes, rounded
 * up to 5 minutes, on the Venezuelan clock, only those still today.
 */
export function quickTimes(
  now: number,
  locale: Locale = DEFAULT_LOCALE,
): { value: string; label: string }[] {
  const when = MESSAGES[locale].when;
  const offsets = [0, 10, 20, 30, 45, 60];
  const venezuela = (ms: number) => new Date(ms - 4 * 3_600_000).toISOString();
  const today = venezuela(now).slice(0, 10);
  const seen = new Set<string>();
  return offsets.flatMap((minutes) => {
    const at = now + minutes * 60_000;
    const rounded = Math.ceil(at / 300_000) * 300_000;
    const iso = venezuela(rounded);
    const value = iso.slice(11, 16);
    if (iso.slice(0, 10) !== today || seen.has(value)) return [];
    seen.add(value);
    return [{ value, label: minutes === 0 ? when.nowAt(value) : when.inMinutes(minutes, value) }];
  });
}

/** The days a driver may schedule a departure: today and the next `ahead` days (ADR-323). */
export function scheduleDays(
  now: number,
  ahead: number,
  locale: Locale = DEFAULT_LOCALE,
): { value: string; label: string }[] {
  const when = MESSAGES[locale].when;
  const names = when.weekdaysShort;
  return Array.from({ length: ahead + 1 }, (_, i) => {
    const at = new Date(now - 4 * 3_600_000 + i * 86_400_000);
    const value = at.toISOString().slice(0, 10);
    const label =
      i === 0
        ? when.today
        : i === 1
          ? when.tomorrow
          : `${names[at.getUTCDay()]} ${Number(value.slice(8, 10))}`;
    return { value, label };
  });
}

/** `HH:MM` that exists (24 h clock). */
export const isClockTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
