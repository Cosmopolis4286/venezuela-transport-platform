import {
  addAmounts,
  DEFAULT_LOCALE,
  INTL_LOCALES,
  type Currency,
  type DriverExpense,
  type ExpenseTrip,
  type Locale,
} from '@vtp/shared-types';

export interface TripCost {
  trip: ExpenseTrip;
  /** What the driver spent on this departure, by currency. */
  totals: { currency: Currency; amount: string }[];
  /** At least one of the costs is shown to the organization. */
  shared: boolean;
}

/** The driver's costs grouped by departure ("cost per trip", ADR-199), newest departure first. */
export function costsByTrip(expenses: readonly DriverExpense[]): TripCost[] {
  const byTrip = new Map<string, TripCost>();
  for (const expense of expenses) {
    if (!expense.trip) continue;
    const entry = byTrip.get(expense.trip.id) ?? { trip: expense.trip, totals: [], shared: false };
    const total = entry.totals.find((t) => t.currency === expense.currency);
    if (total) total.amount = addAmounts(total.amount, expense.amount);
    else
      entry.totals.push({ currency: expense.currency, amount: addAmounts('0.00', expense.amount) });
    entry.shared ||= expense.sharedWithOrganization;
    byTrip.set(expense.trip.id, entry);
  }
  return [...byTrip.values()].sort((a, b) => b.trip.departsAt.localeCompare(a.trip.departsAt));
}

/** "Caracas → Mérida · 6:30 a. m." for the picker, in Venezuelan time. */
export function tripPickerLabel(trip: ExpenseTrip, locale: Locale = DEFAULT_LOCALE): string {
  const when = new Intl.DateTimeFormat(INTL_LOCALES[locale], {
    weekday: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Caracas',
  }).format(new Date(trip.departsAt));
  return `${trip.label} · ${when}`;
}
