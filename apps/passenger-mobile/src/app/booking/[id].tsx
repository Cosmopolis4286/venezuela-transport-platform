import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  LoadError,
  Row,
  Screen,
  SectionLabel,
  SkeletonList,
  Subheading,
  SupportButton,
  VerifyPhone,
  useApi,
  useAuth,
  useCurrentUser,
  useEventStream,
  userMessage,
} from '@vtp/mobile-core';
import {
  formatMoney,
  apiErrorText,
  formatPaymentAmount,
  localTime,
  longDate,
  type Booking,
  type CancellationQuote,
  type CashEligibility,
  type RefundTier,
} from '@vtp/shared-types';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ConnectionWarning } from '@/components/connection-warning';
import { AddToCalendar } from '@/components/add-to-calendar';
import { DriverCard } from '@/components/driver-card';
import { FollowShare } from '@/components/follow-share';
import { BookingHero } from '@/components/booking-hero';
import { BookingTimeline } from '@/components/booking-timeline';
import { LiveCar } from '@/components/live-car';
import { OnwardRide } from '@/components/onward-ride';
import { PaymentReceipt } from '@/components/payment-receipt';
import { InvoicePanel } from '@/components/invoice-panel';
import { PriceBreakdown } from '@/components/price-breakdown';
import { LineReviewCard } from '@/components/line-review-card';
import { ProblemReport } from '@/components/problem-report';
import { PaymentPanel } from '@/components/payment-panel';
import { PaymentConfirmed, useJustConfirmed } from '@/components/payment-confirmed';
import { TicketQr } from '@/components/ticket-qr';
import { ShareTickets } from '@/components/share-tickets';
import { TicketCard } from '@/components/ticket-card';
import { TicketLockGate } from '@/components/ticket-lock-gate';
import { TicketPin } from '@/components/ticket-pin';
import { useT } from '@/i18n/use-t';
import { saveBooking, useSavedTickets } from '@/lib/saved-tickets-store';
import { safeRouteId } from '@/lib/route-id';
import { formatClock, useSecondsLeft } from '@/lib/use-countdown';

export default function BookingScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = safeRouteId(params.id);
  const { api } = useAuth();
  const { t, shared, locale } = useT();
  const user = useCurrentUser();
  const booking = useApi<Booking>(id ? `/me/bookings/${id}` : null);
  const saved = useSavedTickets();
  // The booking, its payment, its trip and the car push their changes (ADR-303): the ticket shows
  // «paid», the trip start or the car's move without pulling. Only while it can still change.
  const [liveTick, setLiveTick] = useState(0);
  const { reload } = booking;
  const following = booking.data?.status === 'held' || booking.data?.status === 'confirmed';
  const streaming = useEventStream(
    id && following ? `/me/bookings/${id}/stream` : null,
    (event) => {
      const kind = (event.data as { kind?: string } | null)?.kind;
      if (kind === 'ready' || kind === 'changed') {
        void reload();
        setLiveTick((tick) => tick + 1);
      }
    },
  );
  // Paid, it stays on the phone to show without signal; cancelled, it goes away.
  useEffect(() => {
    if (booking.data) saveBooking(user.id, booking.data);
  }, [booking.data, user.id]);
  const secondsLeft = useSecondsLeft(booking.data?.expiresAt ?? null);
  // Only an online payment gets the «Payment confirmed» card; a pay-on-boarding booking has none.
  const justConfirmed = useJustConfirmed(
    booking.data?.payment?.confirmedAt ? booking.data.status : undefined,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A link with something that is not an id goes to the list, not to a request.
  if (!id) return <Redirect href="/bookings" />;
  if (!booking.data) {
    return (
      <Screen>
        {booking.error ? (
          <>
            <LoadError loading={booking.loading} onRetry={booking.reload}>
              {booking.error.userMessage}
            </LoadError>
            {saved.bookings.length ? (
              <Button
                title={t.saved.button(saved.bookings.length)}
                onPress={() => router.push('/saved-tickets')}
              />
            ) : null}
          </>
        ) : (
          <SkeletonList count={3} />
        )}
      </Screen>
    );
  }
  const data = booking.data;
  // The server releases the seats when the hold runs out; reflect it without waiting for a reload.
  const status = data.status === 'held' && secondsLeft === 0 ? 'expired' : data.status;
  // A cancelled booking whose payment had confirmed it: the passenger cancelled a paid trip.
  const cancelledPaid = status === 'cancelled' && Boolean(data.payment?.confirmedAt);
  const operatorCancelled = Boolean(data.trip.cancellation);
  const refundDue =
    data.payment?.status === 'refund_due' &&
    status !== 'held' &&
    !cancelledPaid &&
    !operatorCancelled;
  const refunded =
    data.payment?.status === 'refunded' &&
    status !== 'held' &&
    !cancelledPaid &&
    !operatorCancelled;
  const refundText = (payment: NonNullable<Booking['payment']>) =>
    formatPaymentAmount(payment.refundAmount ?? payment.amount, payment.currency, locale);
  // Open tickets (frequency service) are numbered for the day, not tied to a seat.
  const open = data.trip.headwayMinutes !== null;
  const seatLabel = (number: string) => (open ? t.ticket(number) : t.seat(number));

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      booking.mutate(
        await api.request<Booking>(`/me/bookings/${data.id}/cancel`, { method: 'POST' }),
      );
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const ticketsBlock = (
    <>
      <Subheading>{status === 'confirmed' ? t.booking.tickets : t.booking.passengers}</Subheading>
      {data.passengers.map((p) =>
        p.ticket ? (
          <TicketCard
            key={p.seatNumber}
            seat={seatLabel(p.seatNumber)}
            name={`${p.firstName} ${p.lastName}`}
            document={`${p.documentType}-${p.documentNumber}`}
            badge={p.ticket.boardedAt ? <Badge label={t.booking.boarded} tone="success" /> : null}
          >
            <TicketLockGate>
              <TicketQr
                value={p.ticket.qr}
                pin={p.ticket.pin}
                name={`${p.firstName} ${p.lastName}`}
                seat={seatLabel(p.seatNumber)}
              />
              {p.ticket.pin ? <TicketPin pin={p.ticket.pin} /> : null}
            </TicketLockGate>
          </TicketCard>
        ) : (
          <Row key={p.seatNumber}>
            <Badge label={seatLabel(p.seatNumber)} />
            <Body>
              {p.firstName} {p.lastName} · {p.documentType}-{p.documentNumber}
            </Body>
          </Row>
        ),
      )}
    </>
  );

  // A paid, running trip leads with the ticket (the QR is what they show at the door); the rest of
  // the page (receipt, policy, extras) comes after. A finished trip leads with the review prompt.
  const ticketFirst = status === 'confirmed' && !operatorCancelled;
  const reviewCard = (
    <LineReviewCard
      path={`/me/bookings/${data.id}/review`}
      line={data.operator.tradeName ?? data.operator.legalName}
      status={data.review}
      onDone={booking.reload}
    />
  );

  return (
    <Screen>
      {justConfirmed ? <PaymentConfirmed /> : null}
      <BookingHero booking={data} status={status} />
      {data.review.canReview ? reviewCard : null}
      {ticketFirst ? ticketsBlock : null}
      {open ? (
        <Banner tone="info">
          {t.booking.openTicket(
            longDate(data.trip.departsAt, locale),
            localTime(data.trip.departsAt),
            localTime(data.trip.arrivesAt),
          )}
        </Banner>
      ) : null}
      {status === 'held' && data.payment?.status !== 'reported' ? (
        <Banner tone="warning">{t.booking.held(formatClock(secondsLeft))}</Banner>
      ) : null}
      {status === 'confirmed' ? (
        <Banner tone="success">
          {data.tripPack
            ? `${t.booking.paidWithPack(data.tripPack.code)} ${t.booking.showQr}`
            : t.booking.confirmed}
        </Banner>
      ) : null}
      {status === 'expired' ? <Banner tone="error">{t.booking.expired}</Banner> : null}
      {refundDue ? <Banner tone="warning">{t.booking.refundDue}</Banner> : null}
      {refunded ? <Banner tone="info">{t.booking.refunded}</Banner> : null}
      {data.payment ? <PaymentReceipt payment={data.payment} locale={locale} /> : null}
      {data.trip.delay && !data.trip.cancellation && status === 'confirmed' ? (
        <Banner tone="warning">
          {t.booking.delayed(data.trip.delay.minutes, data.trip.delay.reason)}
        </Banner>
      ) : null}
      {status !== 'cancelled' && status !== 'expired' ? <ConnectionWarning booking={data} /> : null}
      {data.trip.cancellation ? (
        <Banner tone="warning">
          {t.booking.operatorCancelled(data.trip.cancellation.reason)}
          {data.payment?.status === 'refund_due'
            ? ` ${t.booking.operatorRefund(refundText(data.payment))}`
            : data.payment?.status === 'refunded'
              ? ` ${t.booking.operatorRefunded(refundText(data.payment))}`
              : ''}
        </Banner>
      ) : null}
      {cancelledPaid && data.payment && !data.trip.cancellation ? (
        <Banner tone="info">
          {data.payment.status === 'refund_due'
            ? t.booking.cancelledRefund(refundText(data.payment))
            : data.payment.status === 'refunded'
              ? t.booking.cancelledRefunded(refundText(data.payment))
              : t.booking.cancelledNoRefund}
        </Banner>
      ) : null}

      {status === 'confirmed' && !ticketFirst ? ticketsBlock : null}
      {status === 'confirmed' ? <BookingTimeline booking={data} locale={locale} /> : null}
      {data.tripPack && status === 'cancelled' && !operatorCancelled ? (
        <Banner tone="info">{t.booking.cancelledPack(data.tripPack.code)}</Banner>
      ) : null}
      {status === 'held' || status === 'confirmed' ? (
        <Body muted>
          {t.booking.policy}:{' '}
          {data.tripPack ? t.booking.packPolicy : policyText(t, data.refundPolicy)}
        </Body>
      ) : null}

      {status === 'held' ? (
        <PaymentPanel<Booking>
          subject={{
            path: `/me/bookings/${data.id}`,
            payment: data.payment,
            currency: data.total.currency,
          }}
          onUpdate={booking.mutate}
          reload={booking.reload}
        />
      ) : null}

      {status === 'held' ? (
        <CashReservation
          bookingId={data.id}
          disabled={data.payment?.status === 'reported'}
          onReserved={(b) => booking.mutate(b)}
        />
      ) : null}
      {status === 'confirmed' && data.payOnBoarding && !data.payOnBoarding.collected ? (
        <Banner tone="info">
          {t.booking.cashDue(formatMoney(data.total.amount, data.total.currency, locale))}
        </Banner>
      ) : null}

      {status !== 'confirmed' ? ticketsBlock : null}
      {data.pickup && status !== 'cancelled' && status !== 'expired' ? (
        <Banner tone="info">
          {t.booking.pickupAt(
            data.pickup.reference,
            formatMoney(data.pickup.surcharge, data.total.currency, locale),
          )}
        </Banner>
      ) : null}
      {status === 'confirmed' && !operatorCancelled ? <DriverCard booking={data} /> : null}
      {status === 'confirmed' && !operatorCancelled ? (
        <LiveCar booking={data} liveTick={liveTick} streaming={streaming} />
      ) : null}
      {status === 'confirmed' && !operatorCancelled ? <OnwardRide stop={data.to} /> : null}
      {status === 'confirmed' && !operatorCancelled && !data.trip.destinationArrivedAt ? (
        <ShareTickets booking={data} />
      ) : null}
      {status === 'confirmed' && !operatorCancelled && !data.trip.destinationArrivedAt ? (
        <FollowShare booking={data} />
      ) : null}
      {status === 'confirmed' && !operatorCancelled && !data.trip.destinationArrivedAt ? (
        <AddToCalendar booking={data} />
      ) : null}
      <SectionLabel>{t.booking.more}</SectionLabel>
      <ProblemReport booking={data} />
      {data.review.canReview ? null : reviewCard}

      {data.serviceFee ? (
        <>
          <PriceBreakdown
            label={t.booking.total}
            fares={data.fares}
            rate={data.serviceFee.rate}
            fee={data.serviceFee.amount}
            total={data.total.amount}
            currency={data.total.currency}
          />
          {Number(data.serviceFee.amount) > 0 && !operatorCancelled ? (
            <Body muted>{t.fees.notRefunded}</Body>
          ) : null}
        </>
      ) : (
        <Body>
          {t.booking.total}: {formatMoney(data.total.amount, data.total.currency, locale)}
        </Body>
      )}
      {data.payment?.status === 'confirmed' ? (
        <Body muted>
          {t.booking.paidWith(
            shared.paymentMethod[data.payment.method],
            formatPaymentAmount(data.payment.amount, data.payment.currency, locale),
            data.payment.reference,
          )}
        </Body>
      ) : null}
      <InvoicePanel booking={data} onChange={(b) => booking.mutate(b)} />
      <SupportButton bookingCode={data.code} />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {status === 'held' ? (
        <Button
          variant="secondary"
          title={t.booking.cancel}
          loading={busy}
          onPress={() => void cancel()}
        />
      ) : null}
      {status === 'confirmed' && data.payOnBoarding && !data.payOnBoarding.collected ? (
        <Button
          variant="secondary"
          title={t.booking.cancelReservation}
          loading={busy}
          onPress={() => void cancel()}
        />
      ) : status === 'confirmed' ? (
        <CancelPaid bookingId={data.id} onCancelled={(b) => booking.mutate(b)} />
      ) : null}
    </Screen>
  );
}

/** Reserve the held seats and pay the driver in cash when boarding (ADR-077). */
function CashReservation({
  bookingId,
  disabled,
  onReserved,
}: {
  bookingId: string;
  disabled: boolean;
  onReserved: (booking: Booking) => void;
}) {
  const { api } = useAuth();
  const { t, locale } = useT();
  const eligibility = useApi<CashEligibility>('/me/cash-reservation');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rules = eligibility.data;
  // Progressive verification (ADR-225): what is missing, or what they have earned.
  const note = !rules
    ? null
    : rules.blockedBy === 'CASH_NEEDS_VERIFIED_PHONE'
      ? t.booking.cashBlockedPhone
      : rules.blockedBy
        ? apiErrorText(locale, { reason: rules.blockedBy })
        : rules.maxSeats !== null
          ? t.booking.cashNewHint(rules.maxSeats)
          : rules.openLimit > 2
            ? t.booking.cashTrusted(rules.openLimit)
            : null;
  const reserve = async () => {
    setBusy(true);
    setError(null);
    try {
      onReserved(
        await api.request<Booking>(`/me/bookings/${bookingId}/pay-on-boarding`, { method: 'POST' }),
      );
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Card>
        <Subheading>{t.booking.cashTitle}</Subheading>
        <Body muted>{t.booking.cashHint}</Body>
        {note ? <Banner tone={rules?.blockedBy ? 'warning' : 'info'}>{note}</Banner> : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Button
          variant="secondary"
          title={t.booking.cashButton}
          disabled={disabled || Boolean(rules?.blockedBy)}
          loading={busy}
          onPress={() => void reserve()}
        />
      </Card>
      {rules?.blockedBy === 'CASH_NEEDS_VERIFIED_PHONE' ? (
        <VerifyPhone onVerified={() => void eligibility.reload()} />
      ) : null}
    </>
  );
}

/** "100 % up to 48 h before · 50 % up to 2 h before · after that, no refund". */
function policyText(t: ReturnType<typeof useT>['t'], tiers: readonly RefundTier[]): string {
  return [
    ...tiers.map((tier) => t.booking.tier(tier.percent, tier.hoursBefore)),
    t.booking.tierAfter,
  ].join(' · ');
}

/** Cancels a paid trip after showing what would be refunded now, per the operator's policy. */
function CancelPaid({
  bookingId,
  onCancelled,
}: {
  bookingId: string;
  onCancelled: (booking: Booking) => void;
}) {
  const { api } = useAuth();
  const { t, locale } = useT();
  const [quote, setQuote] = useState<CancellationQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const ask = () =>
    run(async () => {
      setQuote(await api.request<CancellationQuote>(`/me/bookings/${bookingId}/cancellation`));
    });
  const confirm = () =>
    run(async () => {
      onCancelled(
        await api.request<Booking>(`/me/bookings/${bookingId}/cancel`, { method: 'POST' }),
      );
      setQuote(null);
    });

  if (!quote) {
    return (
      <View style={{ gap: 12 }}>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Button
          variant="secondary"
          title={t.booking.cancelPaid}
          loading={busy}
          onPress={() => void ask()}
        />
      </View>
    );
  }
  return (
    <Card>
      <Subheading>{t.booking.cancelPaid}</Subheading>
      {!quote.cancellable ? (
        <Body>{t.booking.notCancellable}</Body>
      ) : quote.tripPack ? (
        <Body>
          {quote.tripPack.tripsBack
            ? t.booking.cancelPackBack(quote.tripPack.tripsBack, quote.tripPack.code)
            : t.booking.cancelPackLost}
        </Body>
      ) : quote.refund ? (
        <Body>
          {t.booking.cancelQuote(
            formatPaymentAmount(quote.refund.amount, quote.refund.currency, locale),
            quote.refundPercent,
          )}
        </Body>
      ) : (
        <Body>{t.booking.cancelNoRefund}</Body>
      )}
      <Body muted>
        {t.booking.policy}: {quote.tripPack ? t.booking.packPolicy : policyText(t, quote.policy)}
      </Body>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {quote.cancellable ? (
        <Button title={t.booking.cancelConfirm} loading={busy} onPress={() => void confirm()} />
      ) : null}
      <Button variant="secondary" title={t.booking.cancelKeep} onPress={() => setQuote(null)} />
    </Card>
  );
}
