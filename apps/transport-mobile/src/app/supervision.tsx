import {
  BOARDING_ISSUE_LABELS,
  PROBLEM_KIND_LABELS,
  networkClock,
  todayInVenezuela,
  type BoardingIssue,
  type ProblemReport,
  type TripManifest,
  type TripSummary,
} from '@vtp/shared-types';
import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  PageTitle,
  Row,
  Screen,
  Subheading,
  useApi,
} from '@vtp/mobile-core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { driverName } from '@/lib/dispatch-board';
import { SavedAt } from '@/lib/saved-at';
import { useShowMore } from '@/lib/show-more';
import { boardingCount, soldPercent, tripProgress } from '@/lib/supervision';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/** Who boarded, loaded only when the supervisor asks for it. */
function Boarding({ organizationId, tripId }: { organizationId: string; tripId: string }) {
  const manifest = useApi<TripManifest>(
    `/organizations/${organizationId}/trips/${tripId}/manifest`,
  );
  if (manifest.error && !manifest.data)
    return <Banner tone="error">{manifest.error.userMessage}</Banner>;
  if (!manifest.data) return <Body muted>Cargando…</Body>;
  const { boarded, total } = boardingCount(manifest.data);
  return (
    <Body>
      Abordaron {boarded} de {total} pasajeros.
    </Body>
  );
}

function TripCard({ trip, organizationId }: { trip: TripSummary; organizationId: string }) {
  const [open, setOpen] = useState(false);
  const progress = tripProgress(trip);
  return (
    <Card>
      <Row>
        <Body>{trip.departureTime.slice(0, 5)}</Body>
        <Badge label={progress.label} tone={progress.tone} />
      </Row>
      <Body>{trip.route.name}</Body>
      <Body muted>
        {trip.soldSeats}/{trip.capacity} vendidos ({soldPercent(trip)} %)
        {trip.heldSeats ? ` · ${trip.heldSeats} apartados` : ''}
      </Body>
      <Body muted>
        {trip.vehicle ? trip.vehicle.plate : 'Sin vehículo'} ·{' '}
        {trip.driver ? driverName(trip.driver) : 'Sin conductor'}
      </Body>
      {trip.departedAt ? <Body muted>Salió a las {networkClock(trip.departedAt)}</Body> : null}
      {trip.cancellation ? <Body muted>{trip.cancellation.reason}</Body> : null}
      {open ? (
        <Boarding organizationId={organizationId} tripId={trip.id} />
      ) : trip.soldSeats > 0 && !trip.cancellation ? (
        <Button variant="secondary" title="Ver abordajes" onPress={() => setOpen(true)} />
      ) : null}
    </Card>
  );
}

/**
 * Operaciones móviles, supervisión (read only): today's trips with their occupancy and boarding,
 * tickets that failed at the door and the passengers' open problem reports (ADR-090).
 */
export default function Supervision() {
  const { organizationId, name } = useLocalSearchParams<{
    organizationId: string;
    name: string;
  }>();
  const date = todayInVenezuela();
  const base = `/organizations/${organizationId}`;
  const trips = useApi<TripSummary[]>(organizationId ? `${base}/trips?date=${date}` : null);
  const issues = useApi<BoardingIssue[]>(
    organizationId ? `${base}/tickets/boarding-issues?date=${date}` : null,
  );
  const problems = useApi<ProblemReport[]>(
    organizationId ? `${base}/problem-reports?status=open` : null,
  );
  const list = useShowMore(trips.data);
  const { reload: reloadTrips } = trips;
  const { reload: reloadIssues } = issues;
  const { reload: reloadProblems } = problems;
  const reloadAll = async () => {
    await Promise.all([reloadTrips(), reloadIssues(), reloadProblems()]);
  };
  useRefreshOnFocus(reloadAll);

  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={trips.loading} onRefresh={() => void reloadAll()} />
      }
    >
      <PageTitle title="Supervisión de hoy" subtitle={name} />
      {trips.savedAt ? <SavedAt savedAt={trips.savedAt} /> : null}
      {trips.error && !trips.data ? <Banner tone="error">{trips.error.userMessage}</Banner> : null}

      <Subheading>Salidas</Subheading>
      {trips.data?.length ? (
        <>
          {list.visible.map((t) => (
            <TripCard key={t.id} trip={t} organizationId={organizationId} />
          ))}
          {list.hidden > 0 ? (
            <Button
              variant="secondary"
              title={`Ver ${Math.min(list.hidden, 20)} más (${list.hidden} ocultas)`}
              onPress={list.more}
            />
          ) : null}
        </>
      ) : trips.data ? (
        <Body muted>Hoy no hay salidas con reservas.</Body>
      ) : null}

      <Subheading>Boletos con problema</Subheading>
      {issues.data?.length ? (
        issues.data.map((i) => (
          <Card key={i.id}>
            <Row>
              <Body>{i.bookingCode}</Body>
              <Badge label={BOARDING_ISSUE_LABELS[i.kind]} tone="danger" />
            </Row>
            <Body muted>
              {i.passengerName} · asiento {i.seatNumber} · {i.route.name}
            </Body>
          </Card>
        ))
      ) : issues.data ? (
        <Body muted>Ninguno hoy.</Body>
      ) : null}

      <Subheading>Reclamos abiertos</Subheading>
      {problems.data?.length ? (
        problems.data.map((r) => (
          <Card key={r.id}>
            <Row>
              <Body>{PROBLEM_KIND_LABELS[r.kind]}</Body>
              <Badge label="Abierto" tone="warning" />
            </Row>
            <Body muted>
              {r.route.name} · {r.serviceDate}
              {r.driverName ? ` · ${r.driverName}` : ''}
            </Body>
            {r.comment ? <Body muted>{r.comment}</Body> : null}
          </Card>
        ))
      ) : problems.data ? (
        <Body muted>No hay reclamos abiertos.</Body>
      ) : null}
      <Body muted>Los reclamos se responden desde el portal web.</Body>
    </Screen>
  );
}
