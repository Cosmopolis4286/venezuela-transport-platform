import {
  BOARDING_ISSUE_LABELS,
  SERVICE_CLASS_LABELS,
  longDate,
  networkClock,
  type BoardingIssue,
  isCalendarDate,
  todayInVenezuela,
  type OrganizationMembershipSummary,
  type TripSummary,
} from '@vtp/shared-types';
import { Armchair, Bus, Clock, Ticket } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { OccupancyBar, RowTile } from '@/components/portal/list-bits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { assignmentText, tripProgress } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function TripsPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/trips'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Trips params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Trips({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'bookings.view');
  const { date: rawDate } = await searchParams;
  const date = isCalendarDate(rawDate) ? rawDate : todayInVenezuela();
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, trips, issues] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<TripSummary[]>(`${base}/trips?date=${date}`),
    apiFetch<BoardingIssue[]>(`${base}/tickets/boarding-issues?date=${date}`),
  ]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Viajes y pasajeros</PageTitle>
      </div>
      <PortalStats>
        <PortalStat icon={Bus} tint="blue" label="Salidas" value={trips.length} />
        <PortalStat
          icon={Ticket}
          tint="green"
          label="Vendidos"
          value={trips.reduce((n, t) => n + t.soldSeats, 0)}
        />
        <PortalStat
          icon={Clock}
          tint="amber"
          label="Apartados"
          value={trips.reduce((n, t) => n + t.heldSeats, 0)}
        />
        <PortalStat
          icon={Armchair}
          tint="teal"
          label="Libres"
          value={trips.reduce((n, t) => n + t.capacity - t.soldSeats - t.heldSeats, 0)}
        />
      </PortalStats>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle className="first-letter:uppercase">{longDate(date)}</CardTitle>
              <CardDescription>
                Salidas con reservas, por fecha de salida desde el origen.
              </CardDescription>
            </div>
            <form className="flex gap-2">
              <Input type="date" name="date" defaultValue={date} aria-label="Fecha" />
              <Button type="submit" variant="outline">
                Ver
              </Button>
            </form>
          </div>
          {trips.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay reservas para ese día.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {trips.map((trip) => (
                <li
                  key={trip.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <RowTile>{trip.departureTime.slice(0, 5)}</RowTile>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/portal/organizations/${organization.id}/trips/${trip.id}`}
                          className="font-medium hover:underline"
                        >
                          {trip.route.name}
                        </Link>
                        <Badge variant="outline">{SERVICE_CLASS_LABELS[trip.serviceClass]}</Badge>
                        {tripProgress(trip) ? (
                          <Badge variant="secondary">{tripProgress(trip)}</Badge>
                        ) : null}
                      </div>
                      <OccupancyBar
                        sold={trip.soldSeats}
                        held={trip.heldSeats}
                        capacity={trip.capacity}
                      />
                      <p className="text-sm text-muted-foreground">{assignmentText(trip)}</p>
                    </div>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/portal/organizations/${organization.id}/trips/${trip.id}`}>
                      Lista de pasajeros
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {issues.length ? <BoardingIssues issues={issues} /> : null}
    </>
  );
}

/**
 * Boardings checked without signal that, once they reached the API, turned out to be a ticket
 * already used (another unit or driver) or one whose booking had been cancelled (ADR-049).
 */
function BoardingIssues({ issues }: { issues: BoardingIssue[] }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Abordajes sin señal para revisar ({issues.length})</CardTitle>
          <CardDescription>
            Los conductores validan con la lista guardada en su teléfono cuando no hay señal, y lo
            envían al volver la señal. Estos boletos se aceptaron dos veces o su reserva ya estaba
            cancelada: habla con los conductores y, si hace falta, con el pasajero.
          </CardDescription>
        </div>
        <ul className="flex flex-col divide-y">
          {issues.map((issue) => (
            <li key={issue.id} className="flex flex-col gap-1 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="destructive">{BOARDING_ISSUE_LABELS[issue.kind]}</Badge>
                <span className="font-medium">
                  {issue.bookingCode} · puesto {issue.seatNumber} · {issue.passengerName}
                </span>
              </div>
              <p className="text-muted-foreground">
                {issue.route.name}
                {issue.first
                  ? ` · primero: ${networkClock(issue.first.boardedAt)} con ${issue.first.driverName ?? 'otro conductor'}`
                  : ''}{' '}
                · sin señal: {networkClock(issue.second.boardedAt)} con{' '}
                {issue.second.driverName ?? 'un conductor'}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
