import { localTime, localeSegment, longDate, type Booking, type Locale } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ShareTickets } from '@/components/checkout/share-tickets';
import { Tickets } from '@/components/checkout/tickets';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { getMessages } from '@/i18n/locale';
import type { Messages } from '@/i18n/messages';
import { loadLookedUpBooking } from '@/lib/server/lookup';
import { forgetLookup, lookupBooking } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.lookup.title, robots: { index: false } };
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

async function Lookup({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const { locale, t, shared } = await getMessages();
  const lang = localeSegment(locale);
  const code = typeof query.codigo === 'string' ? query.codigo.slice(0, 20) : '';
  const booking = await loadLookedUpBooking();
  return (
    <section className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t.lookup.title}</h1>
        {booking ? null : <p className="text-muted-foreground">{t.lookup.intro}</p>}
      </header>
      {booking ? (
        <Found booking={booking} lang={lang} locale={locale} t={t} shared={shared} />
      ) : (
        <ActionForm
          action={lookupBooking}
          hidden={{ lang }}
          className="flex max-w-md flex-col gap-4"
        >
          <Field label={t.lookup.code} htmlFor="code" hint={t.lookup.codeHint}>
            <Input
              id="code"
              name="code"
              required
              maxLength={20}
              autoComplete="off"
              autoCapitalize="characters"
              defaultValue={code}
            />
          </Field>
          <Field label={t.lookup.document} htmlFor="documentNumber" hint={t.lookup.documentHint}>
            <Input
              id="documentNumber"
              name="documentNumber"
              required
              maxLength={30}
              inputMode="numeric"
              autoComplete="off"
            />
          </Field>
          <SubmitButton>{t.lookup.submit}</SubmitButton>
          <p className="text-sm text-muted-foreground">{t.lookup.privacy}</p>
        </ActionForm>
      )}
    </section>
  );
}

function Found({
  booking,
  lang,
  locale,
  t,
  shared,
}: {
  booking: Booking;
  lang: string;
  locale: Locale;
  t: Messages;
  shared: Awaited<ReturnType<typeof getMessages>>['shared'];
}) {
  const c = t.checkout;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-lg">
          {booking.from.name} → {booking.to.name}
        </p>
        <p className="text-muted-foreground">
          {longDate(booking.trip.departsAt, locale)}, {localTime(booking.trip.departsAt)}
        </p>
        <p className="text-sm">
          {c.code}: <span className="font-mono font-semibold">{booking.code}</span> ·{' '}
          {shared.bookingStatus[booking.status]}
        </p>
      </div>
      {booking.status === 'confirmed' ? (
        <>
          <Tickets booking={booking} t={c} />
          <ShareTickets
            segment={lang}
            code={booking.code}
            route={`${booking.from.name} → ${booking.to.name}`}
            when={`${longDate(booking.trip.departsAt, locale)}, ${localTime(booking.trip.departsAt)}`}
            label={c.shareWhatsapp}
            message={c.shareMessage}
            title={c.shareTitle}
            hint={c.shareHint}
          />
        </>
      ) : booking.status === 'held' ? (
        <Alert>{c.holdLeft}</Alert>
      ) : null}
      <ActionForm action={forgetLookup} hidden={{ lang }}>
        <SubmitButton variant="outline">{t.lookup.another}</SubmitButton>
      </ActionForm>
      <Link href={`/${lang}`} className="text-sm underline">
        {t.nav.search}
      </Link>
    </div>
  );
}
