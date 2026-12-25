import type { Currency, Parcel, ParcelStatus } from '@vtp/shared-types';

/** Statuses in which the parcel is still in the line's hands. */
const OPEN: readonly ParcelStatus[] = ['registered', 'in_transit', 'arrived'];

export const isOpen = (parcel: Pick<Parcel, 'status'>) => OPEN.includes(parcel.status);

/** How many parcels are in each status, for the tabs. */
export function countByStatus(parcels: readonly Pick<Parcel, 'status'>[]) {
  const counts: Record<ParcelStatus, number> = {
    registered: 0,
    in_transit: 0,
    arrived: 0,
    delivered: 0,
    cancelled: 0,
  };
  for (const parcel of parcels) counts[parcel.status] += 1;
  return counts;
}

/** Parcels the line has not been paid for yet (cancelled ones owe nothing). */
export const uncollected = (parcels: readonly Parcel[]) =>
  parcels.filter((p) => !p.collectedAt && p.status !== 'cancelled');

/** Sums per currency, in the order the currencies first appear. */
export function totalsByCurrency(
  parcels: readonly Pick<Parcel, 'amount' | 'currency'>[],
): { amount: string; currency: Currency }[] {
  const sums = new Map<Currency, number>();
  for (const p of parcels) {
    sums.set(p.currency, (sums.get(p.currency) ?? 0) + Math.round(Number(p.amount) * 100));
  }
  return [...sums].map(([currency, cents]) => ({ currency, amount: (cents / 100).toFixed(2) }));
}

/** A parcel that arrived and nobody picked up for this long is chased. */
export const WAITING_AT_DESTINATION_HOURS = 48;

export function waitingAtDestination(parcel: Parcel, now: number): boolean {
  if (parcel.status !== 'arrived' || !parcel.arrivedAt) return false;
  return now - Date.parse(parcel.arrivedAt) >= WAITING_AT_DESTINATION_HOURS * 3_600_000;
}

/** Hours since the parcel arrived, rounded down; null if it has not arrived. */
export function hoursAtDestination(parcel: Parcel, now: number): number | null {
  if (parcel.status !== 'arrived' || !parcel.arrivedAt) return null;
  return Math.max(0, Math.floor((now - Date.parse(parcel.arrivedAt)) / 3_600_000));
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Search by tracking code, either person's name or phone, or what it carries. */
export function matchesQuery(parcel: Parcel, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  const text = fold(
    [parcel.code, parcel.senderName, parcel.receiverName, parcel.description].join(' '),
  );
  if (text.includes(q)) return true;
  return (
    digits.length >= 4 &&
    [parcel.senderPhone, parcel.receiverPhone].some((phone) =>
      phone.replace(/\D/g, '').includes(digits),
    )
  );
}

/** What each tab shows: the parcel's status, or every one still open. */
export const matchesView = (parcel: Parcel, view: ParcelStatus | 'open' | 'all') =>
  view === 'all' ? true : view === 'open' ? isOpen(parcel) : parcel.status === view;
