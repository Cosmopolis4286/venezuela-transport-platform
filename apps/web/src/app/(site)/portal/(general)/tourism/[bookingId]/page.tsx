import {
  TOURISM_BOOKING_STATUS_LABELS,
  formatMoney,
  formatPaymentAmount,
  formatHoursBefore,
  sharedMessages,
  type PaymentOption,
  type TourismBooking,
  type TourismCancellationQuote,
} from '@vtp/shared-types';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PaymentArea } from '@/components/checkout/booking-view';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Select, Textarea } from '@/components/ui/input';
import { LoadingBlock } from '@/components/ui/loading-block';
import { MESSAGES } from '@/i18n/messages';
import { formatDateTime } from '@/lib/labels';
import { ApiError, apiRequest } from '@/lib/server/api';
import {
  cancelTourismBooking,
  reviewTourismBooking,
  reportTourismPayment,
  simulateTourismPayment,
  startTourismPayment,
} from '../actions';

export const metadata: Metadata = { title: 'Mi reserva de turismo' };

/** `/portal/tourism/<id>`: pay the booking, then it is the traveler's voucher (ADR-262). */
export default function TourismBookingPage({
  params,
  searchParams,
}: PageProps<'/portal/tourism/[bookingId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Booking params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Booking({
  params,
  searchParams,
}: {
  params: Promise<{ bookingId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { bookingId } = await params;
  const change = (await searchParams).cambiar === '1';
  let booking: TourismBooking;
  try {
    booking = await apiRequest<TourismBooking>(
      `/me/tourism-bookings/${encodeURIComponent(bookingId)}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) notFound();
    throw error;
  }
  const payment = booking.payment;
  const waiting = booking.status === 'pending_payment';
  const reported = payment?.status === 'reported';
  const options =
    waiting && !reported && (!payment || payment.status !== 'pending' || change)
      ? await apiRequest<PaymentOption[]>(
          `/me/tourism-bookings/${encodeURIComponent(bookingId)}/payment-options`,
        ).catch(() => [])
      : [];
  const quote =
    booking.status === 'confirmed'
      ? await apiRequest<TourismCancellationQuote>(
          `/me/tourism-bookings/${encodeURIComponent(bookingId)}/cancellation`,
        ).catch(() => null)
      : null;
  const base = `/portal/tourism/${booking.id}`;
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <Link
        href="/portal/tourism"
        className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Mis reservas de turismo
      </Link>
      {waiting ? <AutoRefresh seconds={15} /> : null}
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle>{booking.offer.title}</PageTitle>
        <Badge variant={booking.status === 'confirmed' ? 'default' : 'secondary'}>
          {TOURISM_BOOKING_STATUS_LABELS[booking.status]}
        </Badge>
      </div>
      {booking.status === 'confirmed' ? (
        <Alert>
          ¡Reserva confirmada! Muestra el código <strong>{booking.code}</strong> el día de la
          salida.
        </Alert>
      ) : null}
      {booking.status === 'expired' ? (
        <Alert variant="destructive">
          El tiempo para pagar venció y los cupos se liberaron. Si ya pagaste, escribe a soporte con
          el código {booking.code}.
        </Alert>
      ) : null}
      {booking.status === 'cancelled' ? (
        <Alert variant="destructive">
          {payment?.status === 'refund_due' || payment?.status === 'refunded'
            ? 'Cancelaste esta reserva: el reembolso está en trámite.'
            : 'Esta reserva se canceló sin pagarse.'}
        </Alert>
      ) : null}
      {waiting && booking.paymentDueAt ? (
        <Alert>Tus cupos están apartados hasta {formatDateTime(booking.paymentDueAt)}.</Alert>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>{booking.offer.title}</CardTitle>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Item label="Código">{booking.code}</Item>
            <Item label="Salida">{formatDateTime(booking.departure.startsAt)}</Item>
            <Item label="Lugar">
              {booking.offer.city}, {booking.offer.state}
            </Item>
            <Item label="Cupos">{booking.seats}</Item>
            <Item label="Precio por persona">
              {formatMoney(booking.unitPrice, booking.currency)}
            </Item>
            <Item label="Total">{formatMoney(booking.total, booking.currency)}</Item>
            <Item label="Contacto">
              {booking.contactName} · {booking.contactPhone}
            </Item>
            <Item label="Oferta">
              <Link href={`/es/turismo/${booking.offer.slug}`} className="underline">
                Ver la oferta
              </Link>
            </Item>
          </dl>
        </CardContent>
      </Card>
      {waiting ? (
        <>
          <PaymentArea
            subject={{ id: booking.id, currency: booking.currency }}
            actions={{
              start: startTourismPayment,
              report: reportTourismPayment,
              simulate: simulateTourismPayment,
            }}
            hiddenFields={{ bookingId: booking.id }}
            payment={payment}
            options={options}
            change={change}
            locale="es"
            lang="es"
            base={base}
            rate={null}
            t={MESSAGES.es.checkout}
            shared={sharedMessages('es')}
          />
          {!reported ? (
            <ActionForm action={cancelTourismBooking} hidden={{ bookingId: booking.id }}>
              <SubmitButton
                confirm="Se cancela la reserva y se liberan tus cupos."
                confirmTitle="¿Cancelar la reserva?"
                confirmLabel="Sí, cancelar"
                variant="ghost"
              >
                Cancelar esta reserva
              </SubmitButton>
            </ActionForm>
          ) : null}
        </>
      ) : null}
      {booking.review ? (
        <Alert>
          Tu opinión: {'★'.repeat(booking.review.rating)}
          {booking.review.comment ? ` · ${booking.review.comment}` : ''}
        </Alert>
      ) : null}
      {booking.canReview ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>¿Cómo te fue?</CardTitle>
            <ActionForm action={reviewTourismBooking} hidden={{ bookingId: booking.id }}>
              <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-sm">
                  Calificación
                  <Select name="rating" defaultValue="5">
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {'★'.repeat(n)} ({n})
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Comentario (opcional)
                  <Textarea name="comment" rows={3} maxLength={1000} />
                </label>
                <SubmitButton>Publicar mi opinión</SubmitButton>
              </div>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
      {quote?.cancellable ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Cancelar esta reserva</CardTitle>
            <p className="text-sm text-muted-foreground">
              Se te devuelve todo hasta {formatHoursBefore(quote.tiers[0]!.hoursBefore)} antes de la
              salida, {quote.tiers[1]!.percent} % hasta{' '}
              {formatHoursBefore(quote.tiers[1]!.hoursBefore)} antes y nada después.{' '}
              <strong>
                Si cancelas ahora:{' '}
                {quote.refund
                  ? `${quote.refundPercent} % (${formatPaymentAmount(quote.refund.amount, quote.refund.currency, 'es')})`
                  : 'sin reembolso'}
                .
              </strong>
            </p>
            <ActionForm action={cancelTourismBooking} hidden={{ bookingId: booking.id }}>
              <SubmitButton
                confirm="Se cancela tu reserva con el reembolso indicado arriba. No se puede deshacer."
                confirmTitle="¿Cancelar y pedir el reembolso?"
                confirmLabel="Sí, cancelar"
                variant="outline"
              >
                Cancelar y pedir reembolso
              </SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : booking.status === 'confirmed' ? (
        <p className="text-sm text-muted-foreground">
          {quote?.reason ? `${quote.reason} ` : ''}Para cualquier cambio, escribe a soporte con tu
          código.
        </p>
      ) : null}
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
