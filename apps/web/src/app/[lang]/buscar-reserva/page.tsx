import {
  localTime,
  localeSegment,
  longDate,
  networkClock,
  type Booking,
  type Locale,
} from '@vtp/shared-types';
import { ArrowRight, CircleHelp, Clock3, ShieldCheck, Ticket } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ShareTickets } from '@/components/checkout/share-tickets';
import { BookingTimeline } from '@/components/checkout/booking-timeline';
import { Countdown } from '@/components/checkout/countdown';
import { CopyButton } from '@/components/checkout/copy-button';
import { TicketSet } from '@/components/checkout/ticket-set';
import { OrganizationLogo } from '@/components/organizations/organization-logo';
import { SupportLink } from '@/components/site/support-link';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { getMessages } from '@/i18n/locale';
import type { Messages } from '@/i18n/messages';
import { loadOfficialRate, secondsUntil } from '@/lib/server/checkout';
import { loadLookedUpBooking } from '@/lib/server/lookup';
import { forgetLookup } from './actions';
import { LookupForm } from './lookup-form';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  // The address can carry a booking code: keep the page out of search results and out of Referer.
  return {
    title: t.lookup.title,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

/**
 * `/es/buscar-reserva`: anyone with a booking's code and a passenger's ID number sees its status
 * and tickets, from any browser (ADR-168). The tickets of a guest no longer depend on the browser
 * that bought them. `?codigo=` (from the WhatsApp or e-mail link) fills in the code.
 */
export default function LookupPage({ searchParams }: PageProps<'/[lang]/buscar-reserva'>) {
  return (
    <Suspense fallback={null}>
      <Lookup searchParams={searchParams} />
    </Suspense>
  );
}

const STATUS_VARIANT = {
  confirmed: 'success',
  held: 'warning',
  cancelled: 'secondary',
  expired: 'destructive',
} as const;

async function Lookup({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const { locale, t, shared } = await getMessages();
  const lang = localeSegment(locale);
  const code =
    typeof query.codigo === 'string'
      ? query.codigo
          .toUpperCase()
          .replace(/[^A-Z0-9 -]/g, '')
          .slice(0, 14)
      : '';
  const [looked, rate] = await Promise.all([loadLookedUpBooking(), loadOfficialRate()]);
  const booking = looked?.booking ?? null;
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-6 sm:px-0">
      <header className="flex flex-col gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal/10 text-teal">
          <Ticket className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="text-3xl font-semibold tracking-tight">{t.lookup.title}</h1>
        {booking ? null : <p className="max-w-2xl text-muted-foreground">{t.lookup.intro}</p>}
      </header>
      {booking ? (
        <Found
          booking={booking}
          closesAt={looked!.closesAt}
          rate={rate}
          lang={lang}
          locale={locale}
          t={t}
          shared={shared}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card>
            <CardContent className="p-6">
              <LookupForm lang={lang} initialCode={code} t={t.lookup} />
            </CardContent>
          </Card>
          <aside className="flex flex-col gap-4 rounded-xl border bg-muted/40 p-5 text-sm">
            <p className="flex items-center gap-2 font-semibold">
              <CircleHelp className="h-4 w-4 text-teal" aria-hidden />
              {t.lookup.whereTitle}
            </p>
            <ul className="flex list-disc flex-col gap-2 pl-5 text-muted-foreground">
              <li>{t.lookup.where1}</li>
              <li>{t.lookup.where2}</li>
              <li>{t.lookup.where3}</li>
            </ul>
            <p className="text-muted-foreground">{t.lookup.help}</p>
            <Suspense fallback={null}>
              <SupportLink t={t.support} className="font-medium text-teal underline" />
            </Suspense>
            <p className="flex items-start gap-2 border-t pt-4 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {t.lookup.privacyShared}
            </p>
          </aside>
        </div>
      )}
    </section>
  );
}

function Found({
  booking,
  closesAt,
  rate,
  lang,
  locale,
  t,
  shared,
}: {
  booking: Booking;
  closesAt: number;
  rate: Awaited<ReturnType<typeof loadOfficialRate>>;
  lang: string;
  locale: Locale;
  t: Messages;
  shared: Awaited<ReturnType<typeof getMessages>>['shared'];
}) {
  const c = t.checkout;
  const operator = booking.operator.tradeName ?? booking.operator.legalName;
  const when = `${longDate(booking.trip.departsAt, locale)}, ${localTime(booking.trip.departsAt)}`;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <OrganizationLogo
                name={operator}
                type={booking.operator.type}
                logoUrl={booking.operator.brandLogoUrl}
                className="h-12 w-12"
              />
              <div className="flex flex-col gap-0.5">
                <p className="flex flex-wrap items-center gap-2 text-xl font-semibold">
                  {booking.from.name}
                  <ArrowRight className="h-5 w-5 text-muted-foreground" aria-label="→" />
                  {booking.to.name}
                </p>
                <p className="text-sm text-muted-foreground">{operator}</p>
              </div>
            </div>
            <Badge variant={STATUS_VARIANT[booking.status]}>
              {shared.bookingStatus[booking.status]}
            </Badge>
          </div>
          <p className="text-muted-foreground">{when}</p>
          <p className="text-sm">
            {c.code}: <span className="font-mono font-semibold">{booking.code}</span>{' '}
            <CopyButton value={booking.code} label={c.copy} copied={c.copied} aria={c.copyCode} />
          </p>
          <ul className="flex flex-col gap-1 border-t pt-3 text-sm">
            {booking.passengers.map((person) => (
              <li key={person.seatNumber}>
                {person.firstName} {person.lastName}{' '}
                <span className="text-muted-foreground">
                  · {c.seatOf.replace('{seat}', person.seatNumber)}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {booking.status === 'confirmed' ? (
        <>
          <TicketSet booking={booking} rate={rate} locale={locale} t={c} shared={shared} />
          <BookingTimeline booking={booking} locale={locale} />
          {booking.trip.destinationArrivedAt ? null : (
            <ShareTickets
              segment={lang}
              code={booking.code}
              route={`${booking.from.name} → ${booking.to.name}`}
              when={when}
              label={c.shareWhatsapp}
              message={c.shareMessage}
              title={c.shareTitle}
              hint={c.shareHint}
              copyLabel={c.shareCopyLink}
              copiedLabel={c.shareLinkCopied}
            />
          )}
        </>
      ) : booking.status === 'held' ? (
        <Alert>
          <p>{t.lookup.notPaid}</p>
          {booking.expiresAt ? (
            <p className="mt-1 font-medium">
              <Countdown
                seconds={secondsUntil(booking.expiresAt)}
                label={c.holdLeft}
                over={c.holdOver}
                urgent={c.holdUrgent}
              />
            </p>
          ) : null}
          <Link href={`/${lang}/reserva/${booking.id}`} className="mt-2 inline-block underline">
            {t.lookup.payHere}
          </Link>
        </Alert>
      ) : (
        <Alert>
          {booking.status === 'expired' ? c.expiredHint : c.cancelledTitle}{' '}
          <Link href={`/${lang}/buscar`} className="underline">
            {c.searchAgain}
          </Link>
        </Alert>
      )}
      <div className="flex flex-col gap-3 border-t pt-5 print:hidden">
        <ActionForm action={forgetLookup} hidden={{ lang }} className="flex-row flex-wrap">
          <SubmitButton variant="outline">{t.lookup.close}</SubmitButton>
        </ActionForm>
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {t.lookup.closesAt.replace('{time}', networkClock(new Date(closesAt)))}
        </p>
        <Link href={`/${lang}`} className="text-sm underline">
          {t.nav.search}
        </Link>
      </div>
    </div>
  );
}
