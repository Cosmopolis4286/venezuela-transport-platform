import { MAX_SEATS_PER_BOOKING, localTime, localeSegment, longDate } from '@vtp/shared-types';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { CheckoutForm } from '@/components/checkout/checkout-form';
import { Alert } from '@/components/ui/alert';
import { getMessages } from '@/i18n/locale';
import { seatGrid } from '@/lib/checkout';
import { hasSession, loadAvailability } from '@/lib/server/checkout';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.checkout.title, robots: { index: false } };
}

const param = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

/**
 * `/es/reservar?scheduleId=…&date=…&from=…&to=…`: buy a departure from the web (no app needed):
 * seats, passengers, then the payment page. Buying without an account works (ADR-034).
 */
export default function BookPage({ searchParams }: PageProps<'/[lang]/reservar'>) {
  return (
    <Suspense fallback={null}>
      <Book searchParams={searchParams} />
    </Suspense>
  );
}

async function Book({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { locale, t, shared } = await getMessages();
  const lang = localeSegment(locale);
  const back = (
    <Link
      href={`/${lang}/buscar`}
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
  const trip = await loadAvailability(query);
  if (!trip) {
    return (
      <section className="flex max-w-2xl flex-col gap-4">
        {back}
        <Alert variant="destructive">{t.checkout.loadFailed}</Alert>
      </section>
    );
  }
  const blocked = !trip.bookable || trip.serviceNotice ? t.checkout.notBookable : null;
  const unpriced = trip.fare ? null : t.checkout.noFare;
  const operator = trip.operator.tradeName ?? trip.operator.legalName;
  return (
    <section className="flex max-w-3xl flex-col gap-6">
      {back}
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">
          {trip.from.name} → {trip.to.name}
        </h1>
        <p className="text-muted-foreground">
          {operator} · {shared.serviceClass[trip.serviceClass]}
        </p>
        <p className="text-sm">
          {t.checkout.departs} {longDate(trip.departsAt, locale)}, {localTime(trip.departsAt)} ·{' '}
          {t.checkout.arrives} {localTime(trip.arrivesAt)}
        </p>
      </header>
      {blocked || unpriced ? (
        <Alert variant="destructive">{blocked ?? unpriced}</Alert>
      ) : trip.fare ? (
        <CheckoutForm
          trip={{
            scheduleId: trip.scheduleId,
            serviceDate: trip.serviceDate,
            fromStopId: trip.from.id,
            toStopId: trip.to.id,
            grid: trip.headwayMinutes === null ? seatGrid(trip) : null,
            taken: trip.takenSeats,
            fare: trip.fare,
            serviceFeeRate: trip.serviceFeeRate,
            headwayMinutes: trip.headwayMinutes,
          }}
          lang={lang}
          locale={locale}
          maxSeats={MAX_SEATS_PER_BOOKING}
          needsTerms={!(await hasSession())}
          t={t.checkout}
        />
      ) : null}
    </section>
  );
}
