import { addDaysIso, longDate, type Booking, type Locale } from '@vtp/shared-types';
import { Repeat } from 'lucide-react';
import Link from 'next/link';
import type { Messages } from '@/i18n/messages';

/**
 * «Coming back?»: two links to the search with the stops swapped, for the same day or the next
 * one, so the return trip is one tap from the ticket. `searchBase` is the public search or the
 * portal's.
 */
export function ReturnTrip({
  booking,
  searchBase,
  locale,
  t,
}: {
  booking: Booking;
  searchBase: string;
  locale: Locale;
  t: Messages['checkout'];
}) {
  const link = (date: string) =>
    `${searchBase}?${new URLSearchParams({ from: booking.to.id, to: booking.from.id, date })}`;
  const same = booking.trip.serviceDate;
  const next = addDaysIso(same, 1);
  const chip =
    'inline-flex h-9 items-center rounded-full border bg-background px-4 text-sm font-medium transition-colors hover:bg-accent';
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Repeat className="h-4 w-4 text-teal" aria-hidden />
        {t.returnTitle}
      </h2>
      <p className="text-sm text-muted-foreground">
        {booking.to.name} → {booking.from.name}
      </p>
      <div className="flex flex-wrap gap-2">
        <Link href={link(same)} className={chip}>
          {t.returnSameDay}
        </Link>
        <Link href={link(next)} className={chip}>
          {t.returnNextDay}
          <span className="ml-1.5 text-xs text-muted-foreground">{longDate(next, locale)}</span>
        </Link>
      </div>
    </section>
  );
}
