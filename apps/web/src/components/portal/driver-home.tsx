import {
  localTime,
  longDate,
  type DriverSummary,
  type DriverTrip,
  type UserProfile,
} from '@vtp/shared-types';
import { BusFront, Ticket } from 'lucide-react';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';

/** One assigned departure, with what the driver needs at a glance and a way into its passenger list. */
export function DriverTripCard({ trip }: { trip: DriverTrip }) {
  const company = trip.organization.tradeName ?? trip.organization.legalName;
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-medium">
            {trip.from.name} → {trip.to.name}
          </p>
          <p className="text-sm text-muted-foreground">
            {longDate(trip.departsAt, 'es')}, {localTime(trip.departsAt)} · {company}
          </p>
          <p className="text-sm text-muted-foreground">
            {trip.vehicle ? `Vehículo ${trip.vehicle.plate}` : 'Sin vehículo asignado'} ·{' '}
            {trip.soldSeats} vendidos de {trip.capacity}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {trip.cancellation ? (
            <Badge variant="destructive">Cancelada</Badge>
          ) : trip.arrivedAt ? (
            <Badge variant="secondary">Terminada</Badge>
          ) : trip.departedAt ? (
            <Badge variant="success">En ruta</Badge>
          ) : trip.delay ? (
            <Badge variant="warning">Retraso {trip.delay.minutes} min</Badge>
          ) : (
            <Badge variant="outline">Programada</Badge>
          )}
          <Button asChild size="sm" variant="outline">
            <Link href={`/portal/driving/${trip.id}`}>Ver pasajeros</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * The driver's home on the web: the next assigned departures and what was done in the last week.
 * Marking «Salí» and «Llegué», scanning tickets and the live position are done in the VTP
 * Transportistas app; here the driver prepares: who boards, where, in which vehicle.
 */
export async function DriverHome({ user }: { user: UserProfile }) {
  const [trips, summary] = await Promise.all([
    apiFetch<DriverTrip[]>('/me/driving'),
    apiFetch<DriverSummary>('/me/driving/summary?days=7'),
  ]);
  const upcoming = trips.filter((t) => !t.arrivedAt && !t.cancellation);
  return (
    <>
      <PageTitle>{user.firstName ? `Hola, ${user.firstName}` : 'Panel del conductor'}</PageTitle>
      <PortalStats>
        <PortalStat label="Salidas asignadas" value={String(upcoming.length)} />
        <PortalStat label="Viajes (7 días)" value={String(summary.totals.trips)} />
        <PortalStat label="Pasajeros (7 días)" value={String(summary.totals.passengers)} />
        <PortalStat label="Carreras (7 días)" value={String(summary.totals.rides)} />
      </PortalStats>
      <section className="flex flex-col gap-3" aria-label="Próximas salidas">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Próximas salidas</h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/portal/driving">Ver todas</Link>
          </Button>
        </div>
        {upcoming.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col gap-2 p-6">
              <CardTitle>No tienes salidas asignadas</CardTitle>
              <CardDescription>
                Tu despachador te asigna a una salida y aparece aquí y en la app VTP Transportistas.
              </CardDescription>
            </CardContent>
          </Card>
        ) : (
          upcoming.slice(0, 3).map((trip) => <DriverTripCard key={trip.id} trip={trip} />)
        )}
      </section>
      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/portal/bookings">
          <Card className="h-full transition-colors hover:bg-accent">
            <CardContent className="flex items-center gap-3 p-4">
              <Ticket className="h-5 w-5 text-primary" aria-hidden />
              <span className="text-sm font-medium">Mis viajes como pasajero</span>
            </CardContent>
          </Card>
        </Link>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <BusFront className="h-5 w-5 text-primary" aria-hidden />
            <span className="text-sm">
              «Salí», «Llegué», el escáner de boletos y tu ubicación se manejan en la app VTP
              Transportistas.
            </span>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
