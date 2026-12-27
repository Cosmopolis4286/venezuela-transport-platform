import {
  TAXI_DIRECTION_LABELS,
  TAXI_RIDE_STATUS_LABELS,
  TRANSPORT_MODE_LABELS,
  formatMoney,
  localTime,
  longDate,
} from '@vtp/shared-types';
import type { TaxiRide } from '@vtp/shared-types';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { AutoRefresh } from '@/components/portal/auto-refresh';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { LoadingBlock } from '@/components/ui/loading-block';
import { ApiError, apiRequest } from '@/lib/server/api';
import { cancelTaxi, rateTaxi } from '../actions';

export const metadata: Metadata = { title: 'Mi taxi' };

/** What the passenger should do next, by how the ride ended (or where it is). */
const NEXT: Record<TaxiRide['status'], string | null> = {
  requested: 'Estamos buscando un conductor. Esta página se actualiza sola.',
  accepted: 'Un conductor aceptó tu viaje y va hacia ti. Dile el código si te lo pide.',
  in_progress: 'Tu viaje está en curso.',
  completed: 'Viaje terminado. Gracias por viajar con VTP.',
  cancelled: 'Este viaje se canceló.',
  expired: 'Nadie aceptó tu taxi a tiempo. Puedes pedir otro: a veces es cuestión de unos minutos.',
};

/**
 * `/portal/taxi/<id>` (ADR-241): follow the ride after asking for it, where a taxi notice from the
 * bell leads. It refreshes by itself while the ride is open, and the passenger can cancel before
 * pickup and rate it once finished. The driver on the map stays in the passenger app.
 */
export default function PortalTaxiRidePage({
  params,
  searchParams,
}: PageProps<'/portal/taxi/[rideId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Ride params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Ride({
  params,
  searchParams,
}: {
  params: Promise<{ rideId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { rideId } = await params;
  const justAsked = (await searchParams).new === '1';
  let ride: TaxiRide;
  try {
    ride = await apiRequest<TaxiRide>(`/me/taxi-rides/${encodeURIComponent(rideId)}`);
  } catch (error) {
    // Not theirs, gone or a malformed id: the API answers 404 / 400 and the page says the same.
    if (error instanceof ApiError && error.status < 500) notFound();
    throw error;
  }
  const where = ride.terminal?.name ?? ride.from?.name ?? ride.address;
  const to = ride.to?.name ?? null;
  const when = ride.scheduledFor
    ? `${longDate(ride.scheduledFor, 'es')}, ${localTime(ride.scheduledFor)}`
    : null;
  const driver = ride.driver
    ? [ride.driver.firstName, ride.driver.lastName].filter(Boolean).join(' ')
    : null;
  const next = NEXT[ride.status];
  const open =
    ride.status === 'requested' || ride.status === 'accepted' || ride.status === 'in_progress';
  const cancellable = ride.status === 'requested' || ride.status === 'accepted';
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <Link
        href="/portal/taxi"
        className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Pedir taxi o moto
      </Link>
      {/* The driver may accept while the page is open. */}
      {open ? <AutoRefresh seconds={10} /> : null}
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle>Mi taxi</PageTitle>
        <Badge>{TAXI_RIDE_STATUS_LABELS[ride.status]}</Badge>
      </div>
      {justAsked && ride.status === 'requested' ? (
        <Alert>
          Enviamos tu pedido a las líneas {to ? 'que hacen el tramo' : 'del terminal'}. Deja esta
          página abierta: se actualiza sola y te avisamos cuando un conductor lo acepte.
        </Alert>
      ) : null}
      {next ? (
        <Alert variant={ride.status === 'expired' ? 'destructive' : 'default'}>{next}</Alert>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>
            {to
              ? `${where} → ${to}`
              : `${ride.direction ? `${TAXI_DIRECTION_LABELS[ride.direction]}: ` : ''}${where}`}
          </CardTitle>
          <CardDescription>
            {to
              ? ride.address
              : ride.direction === 'to_terminal'
                ? `Te recogen en ${ride.address}`
                : `Vas a ${ride.address}`}
          </CardDescription>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {when ? <Item label="Para">{when}</Item> : null}
            {to ? <Item label="Vehículo">{TRANSPORT_MODE_LABELS[ride.mode]}</Item> : null}
            <Item label="Pasajeros">{String(ride.passengers)}</Item>
            {ride.fare ? (
              <Item label="Tarifa">{formatMoney(ride.fare.amount, ride.fare.currency)}</Item>
            ) : null}
            {ride.organization ? (
              <Item label="Línea">
                {ride.organization.tradeName ?? ride.organization.legalName}
              </Item>
            ) : null}
            {driver ? <Item label="Conductor">{driver}</Item> : null}
            {ride.pickupCode && (ride.status === 'accepted' || ride.status === 'in_progress') ? (
              <Item label="Código de recogida">{ride.pickupCode}</Item>
            ) : null}
          </dl>
        </CardContent>
      </Card>
      {cancellable ? (
        <ActionForm action={cancelTaxi} hidden={{ rideId: ride.id }}>
          <SubmitButton
            variant="outline"
            confirm={
              ride.lateCancellationFee
                ? `Cancelar ahora tiene un costo de ${formatMoney(ride.lateCancellationFee.amount, ride.lateCancellationFee.currency)}, que pagas en tu próximo viaje. ¿Cancelar?`
                : '¿Cancelar tu taxi?'
            }
          >
            Cancelar taxi
          </SubmitButton>
          {ride.freeCancellationUntil ? (
            <p className="text-xs text-muted-foreground">
              Cancelar es gratis hasta las {localTime(ride.freeCancellationUntil)}.
            </p>
          ) : null}
        </ActionForm>
      ) : null}
      {ride.status === 'completed' ? (
        ride.rating ? (
          <p className="text-sm">
            Tu calificación: {'★'.repeat(ride.rating)}
            {'☆'.repeat(5 - ride.rating)}
          </p>
        ) : (
          <Card>
            <CardContent className="flex flex-col gap-3 p-6">
              <CardTitle>¿Cómo te fue?</CardTitle>
              <ActionForm action={rateTaxi} hidden={{ rideId: ride.id }}>
                <fieldset className="flex flex-wrap gap-2">
                  <legend className="sr-only">Estrellas</legend>
                  {[1, 2, 3, 4, 5].map((stars) => (
                    <label
                      key={stars}
                      className="flex cursor-pointer items-center rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                    >
                      <input
                        type="radio"
                        name="rating"
                        value={stars}
                        required
                        className="sr-only"
                      />
                      {stars} {stars === 1 ? 'estrella' : 'estrellas'}
                    </label>
                  ))}
                </fieldset>
                <Textarea
                  name="comment"
                  rows={2}
                  maxLength={300}
                  aria-label="Comentario"
                  placeholder="Un comentario (opcional)"
                />
                <SubmitButton>Enviar calificación</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        )
      ) : null}
      {open ? (
        <p className="text-sm text-muted-foreground">
          Para ver al conductor en el mapa o compartir tu viaje usa la app de pasajeros.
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
