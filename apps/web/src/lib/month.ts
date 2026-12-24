import { todayInVenezuela } from '@vtp/shared-types';

/** `?month=2026-10` from the URL, or the current Venezuelan month. */
export function monthParam(raw: string | string[] | undefined): string {
  return typeof raw === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw)
    ? raw
    : todayInVenezuela().slice(0, 7);
}

/** The month `delta` months from `month` (`2026-10`), crossing years. */
export function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const index = year * 12 + (number - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

const MONTH_NAMES = [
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

/** `2026-10` → «octubre de 2026». */
export function monthLabel(month: string): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return `${MONTH_NAMES[number - 1]} de ${year}`;
}
