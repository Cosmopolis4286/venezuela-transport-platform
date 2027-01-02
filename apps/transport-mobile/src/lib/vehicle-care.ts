import {
  MAINTENANCE_KINDS_BY_MODE,
  TRANSPORT_MODES,
  type MaintenanceItem,
  type MaintenanceKind,
  type TransportMode,
} from '@vtp/shared-types';
import { shiftDate } from './dispatch-board';

/** How many reminders are overdue, soon due and fine (the banner on top of «Mi vehículo»). */
export function careSummary(items: readonly Pick<MaintenanceItem, 'status'>[]) {
  const count = (status: MaintenanceItem['status']) =>
    items.filter((item) => item.status === status).length;
  return { overdue: count('overdue'), soon: count('soon'), ok: count('ok'), total: items.length };
}

export const isVehicleMode = (value: unknown): value is TransportMode =>
  typeof value === 'string' && (TRANSPORT_MODES as readonly string[]).includes(value);

/**
 * The vehicle to show first when the driver has not chosen one on this phone: what their own
 * reminders say (a chain means a motorbike, a propeller a boat), else a car.
 */
export function guessVehicleMode(items: readonly Pick<MaintenanceItem, 'kind'>[]): TransportMode {
  const kinds = new Set<MaintenanceKind>(items.map((item) => item.kind));
  if (kinds.has('chain') || kinds.has('spark_plug')) return 'motorcycle';
  if (kinds.has('propeller') || kinds.has('hull') || kinds.has('safety_gear')) return 'boat';
  return 'car';
}

/** Suggested reminders of this vehicle the driver has not added yet, in the suggested order. */
export function missingKinds(
  items: readonly Pick<MaintenanceItem, 'kind'>[],
  mode: TransportMode,
): MaintenanceKind[] {
  const have = new Set<MaintenanceKind>(items.map((item) => item.kind));
  return MAINTENANCE_KINDS_BY_MODE[mode].filter((kind) => !have.has(kind));
}

export type DoneWhen = 'today' | 'yesterday' | 'week' | 'month';
const DAYS_BACK: Record<DoneWhen, number> = { today: 0, yesterday: 1, week: 7, month: 30 };

/** The calendar day for «I did it yesterday / a week ago / a month ago». */
export const doneDate = (today: string, when: DoneWhen): string =>
  shiftDate(today, -DAYS_BACK[when]);

/** A whole number of 1 to 7 digits, or undefined when the text is empty or not that. */
export function wholeNumber(text: string): number | undefined {
  const trimmed = text.trim();
  return /^\d{1,7}$/.test(trimmed) ? Number(trimmed) : undefined;
}

/**
 * What to send to change how often a reminder comes. A blank field clears that interval; text
 * that is not a positive whole number is an error. At least one interval must remain.
 */
export function intervalChange(
  days: string,
  km: string,
): { everyDays: number | null; everyKm: number | null } | null {
  const parse = (text: string): number | null | undefined => {
    if (!text.trim()) return null;
    const value = wholeNumber(text);
    return value && value > 0 ? value : undefined;
  };
  const everyDays = parse(days);
  const everyKm = parse(km);
  if (everyDays === undefined || everyKm === undefined) return null;
  if (everyDays === null && everyKm === null) return null;
  return { everyDays, everyKm };
}
