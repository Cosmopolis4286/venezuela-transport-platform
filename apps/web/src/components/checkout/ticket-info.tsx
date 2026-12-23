import {
  formatMoney,
  formatPaymentAmount,
  localeSegment,
  longDate,
  networkClock,
  toNetworkIso,
  type Booking,
  type Locale,
  type VesRate,
} from '@vtp/shared-types';
import { CalendarPlus } from 'lucide-react';
import { Money } from '@/components/checkout/money';
import { PrintButton } from '@/components/checkout/copy-button';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { fill } from '@/lib/checkout';
import type { Messages } from '@/i18n/messages';
import { calendarHref, hoursText, ticketCalendar } from '@/lib/ticket';

type Shared = { paymentMethod: Record<string, string> };

/** Everything about a confirmed booking that is not a boarding pass. */
export function TicketInfo({
  booking,
  t,
  locale,
}: {
  booking: Booking;
  t: Messages['checkout'];
  locale: Locale;
}) {
  const { trip } = booking;
  const operator = booking.operator.tradeName ?? booking.operator.legalName;
  const ics = ticketCalendar({
    code: booking.code,
    from: booking.from.name,
    to: booking.to.name,
    operator,
    departsAt: trip.departsAt,
    endsAt: trip.headwayMinutes === null ? trip.arrivesAt : null,
    description: `${t.reservationLabel} ${booking.code} · ${booking.passengers
      .map((p) => `${p.firstName} ${p.lastName} (${p.seatNumber})`)
      .join(', ')}`,
  });

  return (
    <div className="flex flex-col gap-4">
      {trip.cancellation ? (
        <Alert variant="destructive">
          {t.cancelledTrip} {trip.cancellation.reason}
        </Alert>
      ) : null}
      {booking.connection?.atRisk ? (
        <Alert>
          <strong>{t.connectionTitle}</strong>{' '}
          {fill(t.connectionBody, {
            route: booking.connection.fromBooking.routeName,
            arrival: `${longDate(booking.connection.expectedArrival, locale)}, ${networkClock(new Date(booking.connection.expectedArrival))}`,
          })}{' '}
          <a
            className="font-medium underline"
            href={`/${localeSegment(locale)}/buscar?${new URLSearchParams({
              from: booking.from.id,
              to: booking.to.id,
              date: trip.serviceDate,
            }).toString()}`}
          >
            {t.connectionSearch}
          </a>
        </Alert>
      ) : null}
      {trip.delay ? (
        <Alert>
          <strong>{fill(t.delayTitle, { minutes: trip.delay.minutes })}</strong>
          {trip.delay.reason ? ` · ${trip.delay.reason}` : ''}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <PrintButton label={t.printTicket} />
        <Button asChild variant="outline">
          <a href={calendarHref(ics)} download={`vtp-${booking.code}.ics`}>
            <CalendarPlus className="h-4 w-4" aria-hidden />
            {t.addCalendar}
          </a>
        </Button>
      </div>
      <p className="text-sm text-muted-foreground print:hidden">{t.ticketTip}</p>
    </div>
  );
}

/** Checklist, payment, charges and refund policy: the lower half of the ticket page. */
export function TicketDetails({
  booking,
  rate,
  locale,
  t,
  shared,
}: {
  booking: Booking;
  rate: VesRate | null;
  locale: Locale;
  t: Messages['checkout'];
  shared: Shared;
}) {
  const { payment } = booking;
  const currency = booking.total.currency;
  const price = (amount: string) => (
    <Money amount={amount} currency={currency} rate={rate} locale={locale} usdHint={t.usdHint} />
  );
  const tiers = [...booking.refundPolicy].sort((a, b) => b.hoursBefore - a.hoursBefore);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Card title={t.beforeTitle}>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>{t.before1}</li>
          <li>{t.before2}</li>
          <li>{t.before3}</li>
          <li>{t.before4}</li>
        </ul>
      </Card>

      <Card title={t.paymentTitle}>
        <div className="space-y-1 text-sm">
          {booking.payOnBoarding ? (
            <p>{booking.payOnBoarding.collected ? t.cashCollected : t.cashOnBoarding}</p>
          ) : booking.tripPack ? (
            <p>{booking.tripPack.code}</p>
          ) : payment ? (
            <>
              <p>
                {fill(t.paidWith, {
                  method: shared.paymentMethod[payment.method] ?? payment.method,
                })}
                {payment.confirmedAt
                  ? ` · ${fill(t.paidOn, {
                      date: `${longDate(toNetworkIso(payment.confirmedAt), locale)}, ${networkClock(payment.confirmedAt)}`,
                    })}`
                  : ''}
              </p>
              <p className="text-muted-foreground">
                {formatPaymentAmount(payment.amount, payment.currency, locale)} · {t.payReference}:{' '}
                <span className="font-mono">{payment.payerReference ?? payment.reference}</span>
              </p>
            </>
          ) : null}
          {booking.invoice?.number ? (
            <p className="text-muted-foreground">
              {fill(t.invoiceLine, { number: booking.invoice.number })}
            </p>
          ) : null}
        </div>
      </Card>

      <Card title={t.breakdownTitle}>
        <div className="space-y-1 text-sm">
          {booking.passengers.map((p) => (
            <Line
              key={p.seatNumber}
              label={fill(t.farePassenger, { name: `${p.firstName} ${p.lastName}` })}
            >
              {formatMoney(p.fare, currency, locale)}
            </Line>
          ))}
          {booking.serviceFee ? (
            <Line
              label={fill(t.serviceFee, {
                rate: Number(booking.serviceFee.rate).toLocaleString(locale),
              })}
            >
              {formatMoney(booking.serviceFee.amount, currency, locale)}
            </Line>
          ) : null}
          <div className="flex items-start justify-between gap-4 border-t pt-2 font-semibold">
            <span>{t.total}</span>
            {price(booking.total.amount)}
          </div>
          {booking.pickup ? (
            <p className="text-xs text-muted-foreground">
              {fill(t.pickupSurcharge, {
                amount: formatMoney(booking.pickup.surcharge, currency, locale),
              })}
            </p>
          ) : null}
        </div>
      </Card>

      <Card title={t.refundTitle}>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {tiers.map((tier) => (
            <li key={tier.hoursBefore}>
              {fill(t.refundTier, { time: hoursText(tier.hoursBefore), percent: tier.percent })}
            </li>
          ))}
          <li>{t.refundNone}</li>
          {booking.serviceFee ? <li>{t.refundFee}</li> : null}
        </ul>
      </Card>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border p-4 break-inside-avoid">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span>{label}</span>
      <span>{children}</span>
    </div>
  );
}
