import {
  networkClock,
  todayInVenezuela,
  type BoardingIssue,
  type ProblemReport,
  type TripManifest,
  type TripSummary,
} from '@vtp/shared-types';
import {
  Badge,
  Body,
  Button,
  Card,
  LoadError,
  PageTitle,
  Row,
  Screen,
  Subheading,
  useApi,
} from '@vtp/mobile-core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { useT } from '@/i18n/use-t';
import { driverName } from '@/lib/dispatch-board';
import { SavedAt } from '@/lib/saved-at';
import { useShowMore } from '@/lib/show-more';
import { boardingCount, soldPercent, tripProgress } from '@/lib/supervision';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/** Who boarded, loaded only when the supervisor asks for it. */
function Boarding({ organizationId, tripId }: { organizationId: string; tripId: string }) {
  const { t } = useT();
  const manifest = useApi<TripManifest>(
    `/organizations/${organizationId}/trips/${tripId}/manifest`,
  );
  if (manifest.error && !manifest.data)
    return (
      <LoadError onRetry={manifest.reload} loading={manifest.loading}>
        {manifest.error.userMessage}
      </LoadError>
    );
  if (!manifest.data) return <Body muted>{t.supervision.loading}</Body>;
  const { boarded, total } = boardingCount(manifest.data);
  return <Body>{t.supervision.boarded(boarded, total)}</Body>;
}

function TripCard({ trip, organizationId }: { trip: TripSummary; organizationId: string }) {
  const { t, locale } = useT();
  const [open, setOpen] = useState(false);
  const progress = tripProgress(trip, locale);
  return (
    <Card>
      <Row>
        <Body>{trip.departureTime.slice(0, 5)}</Body>
        <Badge label={progress.label} tone={progress.tone} />
      </Row>
      <Body>{trip.route.name}</Body>
      <Body muted>
        {t.supervision.sold(trip.soldSeats, trip.capacity, soldPercent(trip))}
        {trip.heldSeats ? t.supervision.held(trip.heldSeats) : ''}
      </Body>
      <Body muted>
        {trip.vehicle ? trip.vehicle.plate : t.supervision.noVehicle} ·{' '}
        {trip.driver ? driverName(trip.driver, locale) : t.supervision.noDriver}
      </Body>
      {trip.departedAt ? (
        <Body muted>{t.supervision.departedAt(networkClock(trip.departedAt))}</Body>
      ) : null}
      {trip.cancellation ? <Body muted>{trip.cancellation.reason}</Body> : null}
      {open ? (
        <Boarding organizationId={organizationId} tripId={trip.id} />
      ) : trip.soldSeats > 0 && !trip.cancellation ? (
        <Button
          variant="secondary"
          title={t.supervision.seeBoarding}
          onPress={() => setOpen(true)}
        />
      ) : null}
    </Card>
  );
}

/**
 * Operaciones móviles, supervisión (read only): today's trips with their occupancy and boarding,
 * tickets that failed at the door and the passengers' open problem reports (ADR-090).
 */
export default function Supervision() {
  const { t } = useT();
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
      <PageTitle title={t.supervision.title} subtitle={name} />
      {trips.savedAt ? <SavedAt savedAt={trips.savedAt} /> : null}
      {trips.error && !trips.data ? (
        <LoadError onRetry={trips.reload} loading={trips.loading}>
          {trips.error.userMessage}
        </LoadError>
      ) : null}

      <Subheading>{t.supervision.departures}</Subheading>
      {trips.data?.length ? (
        <>
          {list.visible.map((trip) => (
            <TripCard key={trip.id} trip={trip} organizationId={organizationId} />
          ))}
          {list.hidden > 0 ? (
            <Button
              variant="secondary"
              title={t.supervision.showMore(Math.min(list.hidden, 20), list.hidden)}
              onPress={list.more}
            />
          ) : null}
        </>
      ) : trips.data ? (
        <Body muted>{t.supervision.noDepartures}</Body>
      ) : null}

      <Subheading>{t.supervision.issues}</Subheading>
      {issues.data?.length ? (
        issues.data.map((i) => (
          <Card key={i.id}>
            <Row>
              <Body>{i.bookingCode}</Body>
              <Badge label={t.boardingIssue[i.kind]} tone="danger" />
            </Row>
            <Body muted>
              {t.supervision.issueLine(i.passengerName, i.seatNumber, i.route.name)}
            </Body>
          </Card>
        ))
      ) : issues.data ? (
        <Body muted>{t.supervision.none}</Body>
      ) : null}

      <Subheading>{t.supervision.claims}</Subheading>
      {problems.data?.length ? (
        problems.data.map((r) => (
          <Card key={r.id}>
            <Row>
              <Body>{t.problemKind[r.kind]}</Body>
              <Badge label={t.supervision.open} tone="warning" />
            </Row>
            <Body muted>
              {r.route.name} · {r.serviceDate}
              {r.driverName ? ` · ${r.driverName}` : ''}
            </Body>
            {r.comment ? <Body muted>{r.comment}</Body> : null}
          </Card>
        ))
      ) : problems.data ? (
        <Body muted>{t.supervision.noClaims}</Body>
      ) : null}
      <Body muted>{t.supervision.answerInPortal}</Body>
    </Screen>
  );
}
