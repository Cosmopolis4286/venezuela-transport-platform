import {
  formatMoney,
  sharedMessages,
  formatPaymentAmount,
  toVes,
  type VesRate,
  localTime,
  localeSegment,
  longDate,
  type Booking,
  type Locale,
  type Payment,
  type PaymentOption,
  PROBLEM_WINDOW_DAYS,
} from '@vtp/shared-types';
import Link from 'next/link';
import { OrganizationLogo } from '@/components/organizations/organization-logo';
import { BoardingPass } from '@/components/checkout/boarding-pass';
import { BookingTimeline } from '@/components/checkout/booking-timeline';
import { BookingLivePanel } from '@/components/checkout/booking-live-panel';
import { BookingProblemReport } from '@/components/checkout/booking-problem-report';
import { Countdown } from '@/components/checkout/countdown';
import { CopyButton } from '@/components/checkout/copy-button';
import { Money, RateNote } from '@/components/checkout/money';
import { SaveAccount } from '@/components/checkout/save-account';
import { CrumbLabel } from '@/components/layout/crumb';
import { CheckoutSteps } from '@/components/checkout/steps';
import { TicketDetails, TicketInfo } from '@/components/checkout/ticket-info';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { MESSAGES } from '@/i18n/messages';
import type { Messages } from '@/i18n/messages';
import { fill } from '@/lib/checkout';
import {
  loadBooking,
  loadBookingLive,
  loadBookingProblemReport,
  loadCancellationQuote,
  loadIsGuest,
  loadOfficialRate,
  loadPaymentOptions,
  secondsUntil,
} from '@/lib/server/checkout';
import { SaveOffline } from '@/components/checkout/save-offline';
import { ShareTickets } from '@/components/checkout/share-tickets';
import {
  cancelBooking,
  emailTickets,
  reportPayment,
  simulatePayment,
  startPayment,
} from '@/app/[lang]/(inner)/reserva/[id]/actions';

/** How often a booking waiting for its payment is reloaded to pick up the confirmation. */
const REFRESH_SECONDS = 5;
const LIVE_REFRESH_SECONDS = 15;
const LIVE_WINDOW_MS = 30 * 60_000;

/** Read the request time through a helper so render remains free of impure calls. */
function currentTimestamp() {
  return Date.now();
}

/**
 * Hidden fields of every form: the language, the booking and, inside the portal, where to come
 * back.
 */
function returnTo(lang: string, bookingId: string, base: string): Record<string, string> {
  return base.startsWith('/portal/') ? { lang, bookingId, portal: '1' } : { lang, bookingId };
}

export async function BookingView({
  id,
  query,
  locale,
  base,
}: {
  id: string;
  query: Record<string, string | string[] | undefined>;
  locale: Locale;
  /**
   * URL of this booking page: where its links and actions return to (`/es/reserva/<id>` or the
   * portal's).
   */
  base: string;
}) {
  const change = query.cambiar !== undefined;
  const accountCreated = query.cuenta !== undefined;
  const cancelling = query.cancelar !== undefined;
  const t = MESSAGES[locale];
  const shared = sharedMessages(locale);
  const lang = localeSegment(locale);
  const c = t.checkout;
  const [booking, rate, isGuest] = await Promise.all([
    loadBooking(id),
    loadOfficialRate(),
    loadIsGuest(),
  ]);
  if (!booking) {
    return (
      <section className="flex max-w-2xl flex-col gap-4">
        <Alert variant="destructive">{c.notFound}</Alert>
        <SearchLink lang={lang} label={c.searchAgain} />
      </section>
    );
  }
  const liveWindowEnd = booking.trip.destinationArrivedAt
    ? Date.parse(booking.trip.destinationArrivedAt)
    : Date.parse(booking.trip.arrivesAt);
  const liveWindow =
    booking.status === 'confirmed' &&
    currentTimestamp() >= Date.parse(booking.trip.departsAt) - LIVE_WINDOW_MS &&
    currentTimestamp() <= liveWindowEnd + LIVE_WINDOW_MS;
  const [problemReport, live] = await Promise.all([
    booking.status === 'confirmed' ? loadBookingProblemReport(booking.id) : Promise.resolve(null),
    liveWindow ? loadBookingLive(booking.id) : Promise.resolve(null),
  ]);
  // Match the API window: an early actual departure opens reporting; actual destination
  // arrival starts the seven-day deadline. Scheduled times remain the fallback until recorded.
  const tripEvents = booking.trip as Booking['trip'] & {
    departedAt?: string | null;
    destinationArrivedAt?: string | null;
  };
  const reportStartsAt = tripEvents.departedAt
    ? Math.min(Date.parse(booking.trip.departsAt), Date.parse(tripEvents.departedAt))
    : Date.parse(booking.trip.departsAt);
  const reportEndsAt = tripEvents.destinationArrivedAt
    ? Date.parse(tripEvents.destinationArrivedAt)
    : Date.parse(booking.trip.arrivesAt);
  const canReportProblem =
    booking.status === 'confirmed' &&
    currentTimestamp() >= reportStartsAt &&
    currentTimestamp() <= reportEndsAt + PROBLEM_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const payment = booking.payment;
  const held = booking.status === 'held';
  const waiting = held && (payment?.status === 'pending' || payment?.status === 'reported');
  const options =
    held && (!waiting || change) && payment?.status !== 'reported'
      ? await loadPaymentOptions(booking.id)
      : [];
  // A trip that already left (or whose passenger boarded) cannot be cancelled: no option at all.
  const departed =
    secondsUntil(booking.trip.departsAt) <= 0 ||
    booking.passengers.some((person) => Boolean(person.ticket?.boardedAt));
  const secondsLeft = booking.expiresAt ? secondsUntil(booking.expiresAt) : 0;

  return (
    <section className="flex max-w-3xl flex-col gap-6">
      <CrumbLabel label={booking.code} />
      {waiting ? <AutoRefresh seconds={REFRESH_SECONDS} /> : null}
      {held || booking.status === 'confirmed' ? (
        <CheckoutSteps
          current={booking.status === 'confirmed' ? 4 : 2}
          ariaLabel={c.stepsLabel}
          labels={[c.stepSeats, c.stepPassengers, c.stepPay, c.stepTicket]}
        />
      ) : null}
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <OrganizationLogo
            name={booking.operator.tradeName ?? booking.operator.legalName}
            type={booking.operator.type}
            logoUrl={booking.operator.brandLogoUrl}
            className="h-12 w-12"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-3xl font-semibold tracking-tight">
              {booking.status === 'confirmed'
                ? c.confirmedTitle
                : booking.status === 'expired'
                  ? c.expiredTitle
                  : booking.status === 'cancelled'
                    ? c.cancelledTitle
                    : c.bookingTitle}
            </h1>
            <p className="text-muted-foreground">
              {booking.from.name} → {booking.to.name} · {longDate(booking.trip.departsAt, locale)},{' '}
              {localTime(booking.trip.departsAt)}
            </p>
            <p className="text-sm">
              {c.code}: <span className="font-mono font-semibold">{booking.code}</span>{' '}
              <CopyButton value={booking.code} label={c.copy} copied={c.copied} aria={c.copyCode} />{' '}
              · {shared.bookingStatus[booking.status]}
            </p>
          </div>
        </div>
      </header>

      {held && booking.expiresAt ? (
        <Alert>
          <Countdown
            key={secondsLeft}
            seconds={secondsLeft}
            label={c.holdLeft}
            over={c.holdOver}
            urgent={c.holdUrgent}
          />
        </Alert>
      ) : null}

      {booking.status === 'expired' || booking.status === 'cancelled' ? (
        <>
          <p className="text-muted-foreground">
            {booking.status === 'expired' ? c.expiredHint : ''}
          </p>
          <SearchLink lang={lang} label={c.searchAgain} />
        </>
      ) : null}

      {booking.status === 'confirmed' ? (
        <Tickets booking={booking} rate={rate} locale={locale} t={c} shared={shared} />
      ) : null}
      {booking.status === 'confirmed' ? (
        <BookingTimeline booking={booking} locale={locale} />
      ) : null}
      {live ? <BookingLivePanel live={live} locale={locale} /> : null}
      {live && live.status !== 'arrived' && live.status !== 'unavailable' ? (
        <AutoRefresh seconds={LIVE_REFRESH_SECONDS} />
      ) : null}
      <BookingRefundReceipt payment={booking.payment} locale={locale} />
      {canReportProblem || problemReport ? (
        <BookingProblemReport
          bookingId={booking.id}
          base={base}
          lang={lang}
          report={problemReport}
          canSubmit={canReportProblem}
          locale={locale}
        />
      ) : null}
      {booking.status === 'confirmed' && !departed ? <SaveOffline segment={lang} /> : null}
      {booking.status === 'confirmed' && !booking.trip.destinationArrivedAt ? (
        <ShareTickets
          segment={lang}
          code={booking.code}
          route={`${booking.from.name} → ${booking.to.name}`}
          when={`${longDate(booking.trip.departsAt, locale)}, ${localTime(booking.trip.departsAt)}`}
          label={c.shareWhatsapp}
          message={c.shareMessage}
          title={c.shareTitle}
          hint={c.shareHint}
          copyLabel={c.shareCopyLink}
          copiedLabel={c.shareLinkCopied}
          emailHeading={c.shareEmailOr}
        >
          <ActionForm
            action={emailTickets}
            hidden={returnTo(lang, booking.id, base)}
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Field label={c.emailLabel} htmlFor="ticketEmail">
                <Input
                  id="ticketEmail"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                />
              </Field>
            </div>
            <SubmitButton variant="outline">{c.emailSend}</SubmitButton>
          </ActionForm>
        </ShareTickets>
      ) : null}

      {held ? (
        <section className="flex flex-col gap-1 rounded-lg border p-4 text-sm">
          <h2 className="font-semibold">{c.tripTitle}</h2>
          <p>
            {booking.from.name} → {booking.to.name}
          </p>
          <p className="text-muted-foreground">
            {longDate(booking.trip.departsAt, locale)} · {localTime(booking.trip.departsAt)} ·{' '}
            {booking.operator.tradeName ?? booking.operator.legalName} ·{' '}
            {fill(c.passengersCount, { n: booking.passengers.length })}
          </p>
        </section>
      ) : null}

      {held ? (
        <PaymentArea
          booking={booking}
          payment={payment}
          options={options}
          change={change}
          locale={locale}
          lang={lang}
          base={base}
          rate={rate}
          t={c}
          shared={shared}
        />
      ) : null}

      <section className="flex flex-col gap-1 rounded-lg border bg-muted/40 p-4 text-sm print:hidden">
        {booking.passengers.map((person) => (
          <p key={person.seatNumber}>
            {person.firstName} {person.lastName} · {fill(c.seatOf, { seat: person.seatNumber })}
          </p>
        ))}
        <div className="mt-2 flex items-start justify-between gap-4 text-base font-semibold">
          <span>{c.total2}</span>
          <Money
            amount={booking.total.amount}
            currency={booking.total.currency}
            rate={rate}
            locale={locale}
            usdHint={c.usdHint}
          />
        </div>
        {booking.total.currency === 'USD' ? (
          <RateNote
            rate={rate}
            locale={locale}
            note={c.rateNote}
            approx={c.rateApprox}
            missing={c.rateMissing}
          />
        ) : null}
      </section>
      {booking.status === 'cancelled' && booking.payment?.confirmedAt ? (
        <Alert>{c.cancelledPaid}</Alert>
      ) : null}
      {(held || booking.status === 'confirmed') && !booking.trip.cancellation && !departed ? (
        <CancelArea
          booking={booking}
          open={cancelling}
          lang={lang}
          locale={locale}
          base={base}
          t={c}
        />
      ) : null}
      {accountCreated ? <Alert variant="success">{c.accountDone}</Alert> : null}
      {isGuest && (held || booking.status === 'confirmed') ? (
        <SaveAccount
          bookingId={booking.id}
          lang={lang}
          firstName={booking.passengers[0]?.firstName ?? ''}
          lastName={booking.passengers[0]?.lastName ?? ''}
          t={c}
        />
      ) : null}
      <p className="text-sm text-muted-foreground">{c.saved}</p>
    </section>
  );
}

/**
 * "Cancel": a link that opens the confirmation (`?cancelar`), which says what would be refunded
 * right now before anything is cancelled. The seats of a booking nobody paid yet are released.
 */
async function CancelArea({
  booking,
  open,
  lang,
  locale,
  base,
  t,
}: {
  booking: Booking;
  open: boolean;
  lang: string;
  locale: Locale;
  base: string;
  t: Messages['checkout'];
}) {
  const here = base;
  const confirmed = booking.status === 'confirmed';
  const cash = Boolean(booking.payOnBoarding && !booking.payOnBoarding.collected);
  if (!open) {
    return (
      <Button asChild variant="outline" className="w-fit print:hidden">
        <Link href={`${here}?cancelar=1`}>
          {confirmed && !cash ? t.cancelPaid : t.cancelButton}
        </Link>
      </Button>
    );
  }
  // A paid booking asks the API what the policy refunds right now; a held or cash one costs
  // nothing.
  const quote = confirmed && !cash ? await loadCancellationQuote(booking.id) : null;
  const cancellable = !confirmed || cash || quote?.cancellable === true;
  const message = !confirmed
    ? t.cancelFree
    : cash
      ? t.cancelCash
      : !quote
        ? t.cancelFailed
        : !quote.cancellable
          ? t.notCancellable
          : quote.tripPack
            ? quote.tripPack.tripsBack
              ? fill(t.cancelPackBack, { code: quote.tripPack.code })
              : t.cancelPackLost
            : quote.refund
              ? fill(t.cancelQuote, {
                  amount: formatPaymentAmount(quote.refund.amount, quote.refund.currency, locale),
                  percent: quote.refundPercent,
                })
              : t.cancelNoRefund;
  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-destructive/40 p-4 print:hidden"
      aria-labelledby="cancel-title"
    >
      <h2 id="cancel-title" className="font-semibold">
        {t.cancelTitle}
      </h2>
      <p className="text-sm">{message}</p>
      {confirmed && !cash && quote?.cancellable && !quote.tripPack ? (
        <p className="text-xs text-muted-foreground">{t.refundFee}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {cancellable ? (
          <ActionForm action={cancelBooking} hidden={returnTo(lang, booking.id, base)}>
            <SubmitButton variant="destructive">{t.cancelConfirm}</SubmitButton>
          </ActionForm>
        ) : null}
        <Button asChild variant="outline">
          <Link href={here}>{t.cancelKeep}</Link>
        </Button>
      </div>
    </section>
  );
}

/**
 * Bolívares for a payment in dollars-like money (USDT ≈ US$ 1); null for bolívares, reais or no
 * rate.
 */
function vesEquivalent(amount: string, currency: Payment['currency'], rate: VesRate | null) {
  return currency === 'USDT' ? toVes(amount, 'USD', rate) : null;
}

function SearchLink({ lang, label }: { lang: string; label: string }) {
  return (
    <Button asChild className="w-fit">
      <Link href={`/${lang}/buscar`}>{label}</Link>
    </Button>
  );
}

function Tickets({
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
  shared: ReturnType<typeof sharedMessages>;
}) {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted-foreground">{t.confirmedHint}</p>
      <TicketInfo booking={booking} t={t} locale={locale} />
      <div className="flex flex-col gap-4">
        {booking.passengers.map((person) => (
          <BoardingPass
            key={person.seatNumber}
            booking={booking}
            person={person}
            locale={locale}
            t={t}
            classLabel={shared.serviceClass[booking.trip.serviceClass]}
          />
        ))}
      </div>
      <TicketDetails booking={booking} rate={rate} locale={locale} t={t} shared={shared} />
    </div>
  );
}

function PaymentArea({
  booking,
  payment,
  options,
  change,
  locale,
  lang,
  base,
  rate,
  t,
  shared,
}: {
  booking: Booking;
  payment: Payment | null;
  options: PaymentOption[];
  change: boolean;
  locale: Locale;
  lang: string;
  base: string;
  rate: VesRate | null;
  t: Messages['checkout'];
  shared: ReturnType<typeof sharedMessages>;
}) {
  const hidden = returnTo(lang, booking.id, base);
  const pending = payment?.status === 'pending' ? payment : null;
  const reported = payment?.status === 'reported' ? payment : null;
  const active = pending ?? reported;
  const choosing = !active || change;
  return (
    <div className="flex flex-col gap-4">
      {payment?.status === 'refund_due' ? <Alert variant="destructive">{t.mismatch}</Alert> : null}
      {payment?.status === 'rejected' && payment.rejectionReason ? (
        <Alert variant="destructive">{fill(t.rejected, { reason: payment.rejectionReason })}</Alert>
      ) : null}
      {reported ? (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <Alert>{fill(t.reported, { reference: reported.payerReference ?? '' })}</Alert>
          <h2 className="font-semibold">{t.verifyTitle}</h2>
          <ol className="flex flex-col gap-1 text-sm">
            <li>✓ {t.verifyReported}</li>
            <li>• {t.verifyReview}</li>
            <li className="text-muted-foreground">○ {t.verifyTicket}</li>
          </ol>
          <p className="text-sm text-muted-foreground">{t.verifyWait}</p>
        </div>
      ) : null}

      {active && !change ? (
        <>
          <Instructions
            payment={active}
            fareCurrency={booking.total.currency}
            locale={locale}
            rate={rate}
            t={t}
            shared={shared}
          />
          {pending?.manual ? (
            <ActionForm action={reportPayment} hidden={{ ...hidden, paymentId: pending.id }}>
              <Field label={t.operation} htmlFor="operationNumber" hint={t.operationHint}>
                <Input
                  id="operationNumber"
                  name="operationNumber"
                  required
                  minLength={4}
                  maxLength={100}
                  pattern="\S(.*\S)?"
                  title={t.operationInvalid}
                  autoComplete="off"
                  placeholder={t.operationExample}
                />
              </Field>
              <SubmitButton>{t.reportPaid}</SubmitButton>
            </ActionForm>
          ) : null}
          {pending?.simulated ? (
            <ActionForm action={simulatePayment} hidden={{ ...hidden, paymentId: pending.id }}>
              <SubmitButton variant="outline">{t.simulate}</SubmitButton>
            </ActionForm>
          ) : null}
          {pending ? (
            <Link href={`${base}?cambiar=1`} className="w-fit text-sm underline">
              {t.otherMethod}
            </Link>
          ) : null}
        </>
      ) : null}

      {choosing && !reported ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t.howToPay}</h2>
          {options.length === 0 ? <Alert>{t.noOnline}</Alert> : null}
          {options.map((option) => (
            <ActionForm
              key={option.method}
              action={startPayment}
              hidden={{ ...hidden, method: option.method }}
            >
              <SubmitButton variant="outline" size="lg" className="w-full justify-between">
                <span>{fill(t.payWith, { method: shared.paymentMethod[option.method] })}</span>
                <span className="flex flex-col items-end">
                  <span>{formatPaymentAmount(option.amount, option.currency, locale)}</span>
                  {vesEquivalent(option.amount, option.currency, rate) ? (
                    <span className="text-xs font-normal opacity-70">
                      ≈{' '}
                      {formatMoney(
                        vesEquivalent(option.amount, option.currency, rate)!,
                        'VES',
                        locale,
                      )}
                    </span>
                  ) : null}
                </span>
              </SubmitButton>
            </ActionForm>
          ))}
          {active ? (
            <Link href={base} className="w-fit text-sm underline">
              {t.keepMethod}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Instructions({
  payment,
  fareCurrency,
  locale,
  rate,
  t,
  shared,
}: {
  payment: Payment;
  fareCurrency: Booking['total']['currency'];
  locale: Locale;
  rate: VesRate | null;
  t: Messages['checkout'];
  shared: ReturnType<typeof sharedMessages>;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      <p className="text-sm text-muted-foreground">{shared.paymentMethod[payment.method]}</p>
      <p className="text-2xl font-semibold">
        {formatPaymentAmount(payment.amount, payment.currency, locale)}
      </p>
      {vesEquivalent(payment.amount, payment.currency, rate) ? (
        <p className="text-sm text-muted-foreground">
          ≈ {formatMoney(vesEquivalent(payment.amount, payment.currency, rate)!, 'VES', locale)}
        </p>
      ) : null}
      {payment.rate ? (
        <p className="text-sm text-muted-foreground">
          {fill(t.rate, {
            fare: fareCurrency === 'USD' ? 'US$' : 'Bs.',
            rate: Number(payment.rate).toLocaleString(locale, { maximumFractionDigits: 6 }),
            currency: payment.currency,
          })}
        </p>
      ) : null}
      <dl className="flex flex-col gap-1 text-sm">
        {payment.instructions.map((line) => {
          const label = line.key ? t.instructionLabels[line.key] : line.label;
          return (
            <div key={line.label} className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="flex items-center gap-1 font-medium">
                <span className="select-all break-all">{line.value}</span>
                <CopyButton
                  value={line.value}
                  label={t.copy}
                  copied={t.copied}
                  aria={fill(t.copyLabel, { label })}
                />
              </dd>
            </div>
          );
        })}
      </dl>
      {payment.status === 'pending' ? (
        <p className="flex flex-wrap items-center gap-1 text-sm">
          {fill(payment.manual ? t.exactManual : t.exact, { reference: payment.reference })}
          <CopyButton
            value={payment.reference}
            label={t.copy}
            copied={t.copied}
            aria={fill(t.copyLabel, { label: payment.reference })}
          />
        </p>
      ) : null}
    </div>
  );
}


function BookingRefundReceipt({
  payment,
  locale,
}: {
  payment: Payment | null;
  locale: Locale;
}) {
  if (!payment || (payment.status !== 'refund_due' && payment.status !== 'refunded')) {
    return null;
  }
  const copy = {
    es: {
      pending: 'Reembolso pendiente',
      completed: 'Reembolso realizado',
      amount: 'Monto',
      date: 'Fecha',
      reference: 'Referencia bancaria',
    },
    en: {
      pending: 'Refund pending',
      completed: 'Refund completed',
      amount: 'Amount',
      date: 'Date',
      reference: 'Bank reference',
    },
    'pt-BR': {
      pending: 'Reembolso pendente',
      completed: 'Reembolso realizado',
      amount: 'Valor',
      date: 'Data',
      reference: 'Referência bancária',
    },
  }[locale];
  return (
    <section className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
      <p className="font-semibold">
        {payment.status === 'refunded' ? copy.completed : copy.pending}
      </p>
      <p>
        {copy.amount}: {formatPaymentAmount(payment.refundAmount ?? payment.amount, payment.currency, locale)}
      </p>
      {payment.status === 'refunded' && payment.refundedAt ? (
        <p>
          {copy.date}: {localTime(payment.refundedAt)}
        </p>
      ) : null}
      {payment.status === 'refunded' && payment.refundReference ? (
        <p>
          {copy.reference}: <span className="font-mono">{payment.refundReference}</span>
        </p>
      ) : null}
    </section>
  );
}
