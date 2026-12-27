import {
  TAXI_RIDE_STATUS_LABELS,
  TAXI_DIRECTION_LABELS,
  type OperatingZone,
  type TaxiRide,
  type TaxiTerminal,
  type UserProfile,
} from '@vtp/shared-types';
import { Banknote, CarTaxiFront, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { StretchSection } from '@/components/portal/stretch-section';
import { TaxiRequestForm } from '@/components/portal/taxi-request-form';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { MESSAGES } from '@/i18n/messages';
import { requestStretch } from './actions';
import { formatDateTime } from '@/lib/labels';
import { apiFetch, apiRequest } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Pedir taxi o moto' };

const OPEN = ['requested', 'accepted', 'in_progress'];

export default function PortalTaxiPage({ searchParams }: PageProps<'/portal/taxi'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Taxi searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Ask for a taxi to or from a terminal without the app (ADR-241), or, where a zone is active, a
 * taxi or motorcycle between two of its stops (`?tipo=tramo`, ADR-310): the same request the app
 * makes, then follow it on the ride page. Trip packs stay in the app.
 */
async function Taxi({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const terminal = typeof query.terminal === 'string' ? query.terminal : undefined;
  const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');
  const [zones, terminals, rides, me] = await Promise.all([
    apiRequest<OperatingZone[]>('/zones', { auth: false }).catch(() => [] as OperatingZone[]),
    apiRequest<TaxiTerminal[]>('/taxi/terminals', { auth: false }).catch(
      () => [] as TaxiTerminal[],
    ),
    apiFetch<TaxiRide[]>('/me/taxi-rides'),
    apiFetch<UserProfile>('/me'),
  ]);
  const active = zones.filter((zone) => zone.status === 'active');
  const stretch = one(query.tipo) === 'tramo' && active.length > 0;
  const open = rides.find((ride) => OPEN.includes(ride.status));
  const past = rides.filter((ride) => !OPEN.includes(ride.status)).slice(0, 5);
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <PageTitle>Pedir taxi o moto</PageTitle>
        <p className="text-sm text-muted-foreground">
          {stretch
            ? 'Un taxi o una moto entre dos paradas de tu zona, ahora o para más tarde.'
            : 'Un taxi desde o hacia el terminal, con el pedido en tu pantalla hasta que un conductor lo acepte.'}
        </p>
      </div>
      {active.length > 0 ? (
        <nav aria-label="Tipo de viaje" className="flex flex-wrap gap-2">
          {(
            [
              ['/portal/taxi', 'Taxi en el terminal', !stretch],
              ['/portal/taxi?tipo=tramo', 'Moto o taxi por tramo', stretch],
            ] as const
          ).map(([href, label, current]) => (
            <Link
              key={href}
              href={href}
              aria-current={current ? 'page' : undefined}
              className={
                current
                  ? 'rounded-full border border-primary bg-primary/5 px-4 py-1.5 text-sm font-medium text-primary'
                  : 'rounded-full border px-4 py-1.5 text-sm hover:bg-accent'
              }
            >
              {label}
            </Link>
          ))}
        </nav>
      ) : null}

      {open ? (
        <Card className="border-primary">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="flex flex-col gap-1">
              <CardTitle>Ya tienes un taxi en curso</CardTitle>
              <CardDescription>
                {rideTitle(open)} · {TAXI_RIDE_STATUS_LABELS[open.status]}
              </CardDescription>
            </div>
            <Link
              href={`/portal/taxi/${open.id}`}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Ver mi taxi
            </Link>
          </CardContent>
        </Card>
      ) : stretch ? (
        <StretchSection
          query={query}
          zones={active}
          t={MESSAGES.es.taxiStretch}
          locale="es"
          path="/portal/taxi"
          hidden={{ tipo: 'tramo' }}
          action={requestStretch}
          phone={me.phone ?? undefined}
          phoneRequired={!me.phoneVerified}
        />
      ) : terminals.length === 0 ? (
        <Alert>Por ahora no hay terminales con líneas de taxi activas.</Alert>
      ) : (
        <Card>
          <CardContent className="p-6">
            <TaxiRequestForm
              terminals={terminals}
              initialTerminal={terminal}
              phone={me.phone ?? undefined}
            />
          </CardContent>
        </Card>
      )}

      <ul className="grid gap-3 text-sm sm:grid-cols-3">
        <Point icon={<Banknote className="h-5 w-5" />} title="Pagas al conductor">
          Al terminar el viaje, con la tarifa que él te dice al aceptar.
        </Point>
        <Point icon={<CarTaxiFront className="h-5 w-5" />} title="El primero que acepta">
          {stretch
            ? 'Tu pedido llega a las líneas que hacen el tramo. Si nadie lo toma a tiempo, vence.'
            : 'Tu pedido llega a las líneas del terminal. Si nadie lo toma a tiempo, vence.'}
        </Point>
        <Point icon={<ShieldCheck className="h-5 w-5" />} title="Con seguridad">
          Ves quién viene y su placa. Cancelar es gratis antes de que lo acepten.
        </Point>
      </ul>

      {past.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby="taxi-history">
          <h2 id="taxi-history" className="text-lg font-semibold text-navy dark:text-foreground">
            Tus últimos taxis
          </h2>
          <ul className="flex flex-col gap-2">
            {past.map((ride) => (
              <li key={ride.id}>
                <Link
                  href={`/portal/taxi/${ride.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 hover:bg-accent"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{rideTitle(ride)}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(ride.requestedAt)}
                    </span>
                  </span>
                  <Badge variant="secondary">{TAXI_RIDE_STATUS_LABELS[ride.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function rideTitle(ride: TaxiRide): string {
  const place = ride.terminal?.name ?? ride.from?.name ?? '';
  if (ride.to) return `${place} → ${ride.to.name}`;
  return `${ride.direction ? TAXI_DIRECTION_LABELS[ride.direction] : ''} ${place}`.trim();
}

function Point({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col gap-1 rounded-xl border bg-card p-4">
      <span className="text-primary">{icon}</span>
      <span className="font-medium">{title}</span>
      <span className="text-muted-foreground">{children}</span>
    </li>
  );
}
