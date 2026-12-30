import {
  MAX_SEATS_PER_BOOKING,
  localTime,
  localeSegment,
  longDate,
  sharedMessages,
  type Locale,
} from '@vtp/shared-types';
import {
  ArrowLeft,
  ArrowRight,
  Armchair,
  Bike,
  Bus,
  CarTaxiFront,
  ChevronDown,
  Clock,
  Ship,
} from 'lucide-react';
import Link from 'next/link';
import { CheckoutForm } from '@/components/checkout/checkout-form';
import { Money } from '@/components/checkout/money';
import { RefundList } from '@/components/checkout/refund-list';
import { CheckoutSteps } from '@/components/checkout/steps';
import { Alert } from '@/components/ui/alert';
import { MESSAGES } from '@/i18n/messages';
import { fill, seatGrid } from '@/lib/checkout';
import { hoursText } from '@/lib/ticket';
import {
  hasSession,
  loadAccountTraveler,
  loadAvailability,
  loadAvailableMethods,
  loadOfficialRate,
} from '@/lib/server/checkout';

const param = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

/**
 * The booking page of a departure: seats, passengers, then the payment page (ADR-034: buying
 * without an account works). The public `/es/reservar` and the portal's `/portal/search/book` show
 * the same thing; in the portal (`portal`) the person is signed in, «back» returns to the portal
 * search with the same filters and the booking continues in `/portal/bookings/<id>`.
 */
export async function BookTrip({
  searchParams,
  locale,
  portal = false,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  locale: Locale;
  portal?: boolean;
}) {
  const params = await searchParams;
  const t = MESSAGES[locale];
  const shared = sharedMessages(locale);
  const lang = localeSegment(locale);
  const backTo = portal
    ? `/portal/search?${new URLSearchParams({
        from: param(params.from),
        to: param(params.to),
        date: param(params.date),
      })}`
    : `/${lang}/buscar`;
  const back = (
    <Link
      href={backTo}
      className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="h-4 w-4" />
      {t.checkout.back}
    </Link>
  );
  const query = new URLSearchParams({
    scheduleId: param(params.scheduleId),
    serviceDate: param(params.date),
    from: param(params.from),
    to: param(params.to),
  });
  const [trip, rate, account] = await Promise.all([
    loadAvailability(query),
    loadOfficialRate(),
    loadAccountTraveler(),
  ]);
  if (!trip) {
    return (
      <section className="flex max-w-2xl flex-col gap-4">
        {back}
        <Alert variant="destructive">{t.checkout.loadFailed}</Alert>
      </section>
    );
  }
  // What the buyer can pay with, before holding any seat (ADR-229); null when it is not known.
  const methods = trip.fare
    ? await loadAvailableMethods(trip.operator.id, trip.fare.currency)
    : null;
  const noPayment = methods !== null && methods.length === 0 ? t.checkout.noPayment : null;
  const blocked = !trip.bookable || trip.serviceNotice ? t.checkout.notBookable : null;
  const unpriced = trip.fare ? null : t.checkout.noFare;
  const operator = trip.operator.tradeName ?? trip.operator.legalName;
  const minutes = Math.max(
    0,
    Math.round((Date.parse(trip.arrivesAt) - Date.parse(trip.departsAt)) / 60_000),
  );
  const duration =
    minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
  // Sorted by notice, so the first one is the most generous.
  const tiers = [...(trip.refundPolicy ?? [])].sort((a, b) => b.hoursBefore - a.hoursBefore);
  const left = trip.capacity - trip.takenSeats.length;
  // Only worth saying when it is running out (and for seated services).
  const seatsLeft = trip.headwayMinutes === null && left > 0 && left <= 10 ? left : null;
  const VehicleIcon =
    trip.mode === 'car'
      ? CarTaxiFront
      : trip.mode === 'motorcycle'
        ? Bike
        : trip.mode === 'boat'
          ? Ship
          : Bus;
  return (
    <section className="flex max-w-5xl flex-col gap-6">
      {back}
      <CheckoutSteps
        current={0}
        ariaLabel={t.checkout.stepsLabel}
        labels={[
          t.checkout.stepSeats,
          t.checkout.stepPassengers,
          t.checkout.stepPay,
          t.checkout.stepTicket,
        ]}
      />
      <header className="overflow-hidden rounded-3xl bg-gradient-to-br from-navy via-navy to-teal text-white shadow-lg">
        <div className="flex flex-col gap-5 p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1">
              <VehicleIcon className="h-3.5 w-3.5" aria-hidden />
              {shared.transportMode[trip.mode]} · {operator}
            </span>
            <span className="rounded-full bg-white/15 px-3 py-1">
              {shared.serviceClass[trip.serviceClass]}
            </span>
            {trip.amenities.map((a) => (
              <span key={a} className="rounded-full bg-white/10 px-3 py-1">
                {shared.vehicleAmenity[a]}
              </span>
            ))}
            {seatsLeft !== null ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-amber-950">
                <Armchair className="h-3.5 w-3.5" aria-hidden />
                {seatsLeft === 1
                  ? t.checkout.seatsLeftOne
                  : fill(t.checkout.seatsLeft, { n: seatsLeft })}
              </span>
            ) : null}
          </div>
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {trip.from.name}
            <ArrowRight className="h-6 w-6 shrink-0 text-white/70" aria-hidden />
            {trip.to.name}
          </h1>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex flex-col">
                <span className="text-2xl font-semibold">{localTime(trip.departsAt)}</span>
                <span className="text-xs text-white/70">{t.checkout.departs}</span>
              </div>
              <div className="flex flex-col items-center gap-1 text-xs text-white/70">
                <span className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  {duration}
                </span>
                <span className="h-0.5 w-20 rounded-full bg-white/40 sm:w-32" aria-hidden />
              </div>
              <div className="flex flex-col">
                <span className="text-2xl font-semibold">{localTime(trip.arrivesAt)}</span>
                <span className="text-xs text-white/70">{t.checkout.arrives}</span>
              </div>
            </div>
            {trip.fare ? (
              <p className="flex flex-col items-end text-sm">
                <Money
                  amount={trip.fare.amount}
                  currency={trip.fare.currency}
                  rate={rate}
                  locale={locale}
                  usdHint={t.checkout.usdHint}
                  align="right"
                  className="text-2xl font-semibold"
                  secondaryClassName="text-white/80"
                />
                <span className="text-white/70">{t.checkout.perPassenger}</span>
              </p>
            ) : null}
          </div>
          <p className="text-sm text-white/80">{longDate(trip.departsAt, locale)}</p>
        </div>
      </header>
      {!blocked && !unpriced && !noPayment && methods?.length ? (
        <p className="text-sm text-muted-foreground">
          {fill(t.checkout.payWithList, {
            methods: methods.map((method) => shared.paymentMethod[method]).join(', '),
          })}
        </p>
      ) : null}
      {!blocked && !unpriced && !noPayment && trip.fare ? (
        <details className="group rounded-xl border bg-card px-4 py-3 text-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
            <span>
              {tiers[0]
                ? fill(t.checkout.policySummary, {
                    percent: tiers[0].percent,
                    time: hoursText(tiers[0].hoursBefore),
                  })
                : t.checkout.policyNoRefund}
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <h2 className="font-semibold">{t.checkout.refundTitle}</h2>
              <RefundList tiers={tiers} withFee={Number(trip.serviceFeeRate) > 0} t={t.checkout} />
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="font-semibold">{t.checkout.beforeTitle}</h2>
              <ul className="list-disc space-y-1 pl-5">
                <li>{t.checkout.before1}</li>
                <li>{t.checkout.before2}</li>
                <li>{t.checkout.before3}</li>
                <li>{t.checkout.before4}</li>
              </ul>
            </div>
          </div>
        </details>
      ) : null}
      {blocked || unpriced || noPayment ? (
        <Alert variant="destructive">{blocked ?? unpriced ?? noPayment}</Alert>
      ) : trip.fare ? (
        <CheckoutForm
          trip={{
            scheduleId: trip.scheduleId,
            serviceDate: trip.serviceDate,
            fromStopId: trip.from.id,
            toStopId: trip.to.id,
            grid: trip.headwayMinutes === null ? seatGrid(trip) : null,
            taken: trip.takenSeats,
            picked: trip.pickedSeats,
            fare: trip.fare,
            serviceFeeRate: trip.serviceFeeRate,
            headwayMinutes: trip.headwayMinutes,
            emptySeatsOffer: trip.emptySeatsOffer ?? null,
          }}
          lang={lang}
          portal={portal}
          locale={locale}
          maxSeats={MAX_SEATS_PER_BOOKING}
          needsTerms={!(await hasSession())}
          rate={rate}
          account={account}
          t={t.checkout}
        />
      ) : null}
    </section>
  );
}
