import {
  TOURISM_BOOKING_MAX_SEATS,
  departureIsBookable,
  formatMoney,
  tourismText,
  type TourismDepartureDetail,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { ApiError, apiRequest } from '@/lib/server/api';
import { bookTourism } from '../../actions';

export const metadata: Metadata = { title: 'Reservar una salida' };

/** `/portal/tourism/book/<departureId>`: seats and contact, then the booking waits for payment. */
export default function BookTourismPage({
  params,
}: PageProps<'/portal/tourism/book/[departureId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Book params={params} />
    </Suspense>
  );
}

async function Book({ params }: { params: Promise<{ departureId: string }> }) {
  const { departureId } = await params;
  let detail: TourismDepartureDetail;
  try {
    detail = await apiRequest<TourismDepartureDetail>(
      `/tourism/departures/${encodeURIComponent(departureId)}`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) notFound();
    throw error;
  }
  const { departure, offer } = detail;
  const title = tourismText(offer, 'es').title;
  const bookable = departureIsBookable(departure) && departure.price !== null;
  return (
    <div className="flex max-w-xl flex-col gap-5">
      <Link
        href={`/es/turismo/${offer.slug}`}
        className="w-fit text-sm text-muted-foreground hover:underline"
      >
        ← {title}
      </Link>
      <PageTitle>Reservar</PageTitle>
      <Card>
        <CardContent className="flex flex-col gap-1 p-5">
          <p className="font-semibold">{title}</p>
          <p className="text-sm text-muted-foreground">
            {formatDateTime(departure.startsAt)} · {offer.city}, {offer.state}
          </p>
          {departure.price ? (
            <p className="text-sm">
              {formatMoney(departure.price, 'USD')} por persona · quedan {departure.available}{' '}
              {departure.available === 1 ? 'cupo' : 'cupos'}
            </p>
          ) : null}
        </CardContent>
      </Card>
      {!bookable ? (
        <Alert variant="destructive">
          Esta salida ya no se puede reservar (sin cupos, cerrada o sin precio publicado).
        </Alert>
      ) : (
        <ActionForm action={bookTourism}>
          <input type="hidden" name="departureId" value={departure.id} />
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1 text-sm">
              Cupos
              <Input
                type="number"
                name="seats"
                required
                min={1}
                max={Math.min(TOURISM_BOOKING_MAX_SEATS, departure.available)}
                defaultValue={1}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Nombre de contacto
              <Input
                name="contactName"
                required
                minLength={2}
                maxLength={120}
                autoComplete="name"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Teléfono (WhatsApp)
              <Input
                name="contactPhone"
                type="tel"
                required
                minLength={7}
                maxLength={30}
                autoComplete="tel"
                placeholder="0414 1234567"
              />
            </label>
            <p className="text-sm text-muted-foreground">
              Los cupos quedan apartados mientras pagas (hasta 2 horas). Después de pagar te damos
              tu comprobante.
            </p>
            <SubmitButton>Apartar cupos y pagar</SubmitButton>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
