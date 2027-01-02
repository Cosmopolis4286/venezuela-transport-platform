import {
  daysBetween,
  localTime,
  type DriverTrip,
  type OrganizationMembershipSummary,
  type ProviderApplication,
  type ReceivedInvitation,
} from '@vtp/shared-types';
import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Hero,
  LoadError,
  Notice,
  Row,
  Screen,
  Subheading,
  TermsPrompt,
  formatDate,
  statusTone,
  useApi,
  useAuth,
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl } from 'react-native';
import { useT } from '@/i18n/use-t';
import { AdvanceCard } from '@/components/advance-card';
import { DriverLevelCard } from '@/components/driver-level-card';
import { InitialTile, TripTimeline } from '@/components/trip-timeline';
import { CollapsibleSection } from '@/components/collapsible-section';
import { DriverSummaryCard } from '@/components/driver-summary-card';
import { tripDay, tripFill, tripLoad } from '@/lib/driver-trip';
import { OTHER_TRIPS_OPEN_UP_TO, needsProfilePhoto, nextAndOthers } from '@/lib/home-layout';
import { dismissFailed, useOutbox } from '@/lib/outbox-store';
import { useKeepRoutesSaved } from '@/lib/keep-routes';
import { useOfflineSync } from '@/lib/offline-store';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/** Keeps a line's routes and fares on the phone for cash sales without signal (ADR-051). */
function KeepRoutesSaved({ organizationId }: { organizationId: string }) {
  const { api } = useAuth();
  useKeepRoutesSaved(api, organizationId);
  return null;
}

/** Downloads a line's tickets while the app is open (ADR-049); renders nothing. */
function KeepTicketsOffline({ organizationId }: { organizationId: string }) {
  const { api } = useAuth();
  useOfflineSync(api, organizationId);
  return null;
}

export default function Home() {
  const { t, shared, locale } = useT();
  const user = useCurrentUser();
  const { api, state } = useAuth();
  const outbox = useOutbox();
  const offline = state.status === 'signedIn' && state.offline === true;
  const organizations = useApi<OrganizationMembershipSummary[]>('/me/organizations');
  const invitations = useApi<ReceivedInvitation[]>('/me/invitations');
  const application = useApi<ProviderApplication>('/me/application');
  const drives = organizations.data?.some((m) => m.permissions.includes('trips.drive')) ?? false;
  const driving = useApi<DriverTrip[]>(drives ? '/me/driving' : null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { reload: reloadOrganizations } = organizations;
  const { reload: reloadInvitations } = invitations;
  const { reload: reloadApplication } = application;
  const { reload: reloadDriving } = driving;
  const reloadAll = useCallback(async () => {
    await Promise.all([
      reloadOrganizations(),
      reloadInvitations(),
      reloadApplication(),
      reloadDriving(),
    ]);
  }, [reloadOrganizations, reloadInvitations, reloadApplication, reloadDriving]);
  useRefreshOnFocus(reloadAll);

  const respond = async (invitation: ReceivedInvitation, answer: 'accept' | 'decline') => {
    setBusyId(invitation.id);
    setMessage(null);
    try {
      await api.request(`/me/invitations/${invitation.id}/${answer}`, { method: 'POST' });
      const name = invitation.organization.tradeName ?? invitation.organization.legalName;
      setMessage({
        tone: 'success',
        text:
          answer === 'accept'
            ? t.home.nowRole(t.roles[invitation.role].toLowerCase(), name)
            : t.home.declined(name),
      });
      await Promise.all([reloadOrganizations(), reloadInvitations()]);
    } catch (error) {
      setMessage({ tone: 'error', text: userMessage(error) });
    } finally {
      setBusyId(null);
    }
  };

  const noApplication = application.error?.code === 'NOT_FOUND';
  const refreshing =
    organizations.loading || invitations.loading || application.loading || driving.loading;
  const { next: nextTrip, others: otherTrips } = nextAndOthers(driving.data);
  const activeMemberships = (organizations.data ?? []).filter(
    (m) => m.organization.status === 'active',
  );

  const tripCard = (trip: DriverTrip, isNext: boolean) => (
    <Card key={trip.id}>
      {isNext ? <Badge label={t.home.nextTrip} tone="success" /> : null}
      <Row>
        <InitialTile name={trip.route.name} />
        <Body>{tripDay(trip, locale)}</Body>
      </Row>
      <TripTimeline
        departs={localTime(trip.departsAt)}
        arrives={localTime(trip.arrivesAt)}
        from={trip.from.name}
        to={trip.to.name}
        extraDays={daysBetween(trip.departsAt, trip.arrivesAt)}
      />
      <Body muted>{tripLoad(trip, locale)}</Body>
      {tripFill(trip, locale) ? <Banner tone="info">{tripFill(trip, locale)}</Banner> : null}
      <Button
        variant={isNext ? 'primary' : 'secondary'}
        size={isNext ? 'large' : 'default'}
        icon="people"
        title={t.home.seePassengers}
        onPress={() => router.push({ pathname: '/trip/[tripId]', params: { tripId: trip.id } })}
      />
    </Card>
  );

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reloadAll()} />}
    >
      <Hero title={t.home.greeting(user.firstName ?? null)} />
      <TermsPrompt />
      {offline ? <Banner tone="warning">{t.home.offline}</Banner> : null}
      {outbox.pending.length ? (
        <Banner tone="info">{t.home.pending(outbox.pending.length)}</Banner>
      ) : null}
      {outbox.failed.length ? (
        <Card>
          <Subheading>{t.home.failedTitle}</Subheading>
          {outbox.failed.map(({ item, message: why }) => (
            <Body key={item.id}>
              {item.label}: {why}
            </Body>
          ))}
          <Body muted>{t.home.failedHint}</Body>
          <Button variant="secondary" title={t.home.understood} onPress={dismissFailed} />
        </Card>
      ) : null}
      {organizations.data
        ?.filter((m) => m.organization.status === 'active' && m.permissions.includes('trips.drive'))
        .map((m) => (
          <KeepRoutesSaved key={m.organization.id} organizationId={m.organization.id} />
        ))}
      {/* The day's tickets of each line where they validate, kept to check them without signal. */}
      {organizations.data
        ?.filter(
          (m) => m.organization.status === 'active' && m.permissions.includes('tickets.validate'),
        )
        .map((m) => (
          <KeepTicketsOffline key={m.organization.id} organizationId={m.organization.id} />
        ))}
      <Notice message={message} />
      {/* Expired documents stop the trips: this is not left to the bottom of the screen. */}
      {application.data?.expiring.length ? (
        <Card>
          <Banner tone={application.data.expiring.some((e) => e.expired) ? 'error' : 'warning'}>
            {application.data.expiring.some((e) => e.expired) ? t.home.expired : t.home.expiring}
          </Banner>
          <Button
            variant="secondary"
            title={t.home.viewApplication}
            onPress={() => router.push('/application')}
          />
        </Card>
      ) : null}

      {invitations.data?.length ? (
        <>
          <Subheading>{t.home.invitations}</Subheading>
          {invitations.data.map((invitation) => (
            <Card key={invitation.id}>
              <Body>
                {t.home.invitesYou(
                  invitation.organization.tradeName ?? invitation.organization.legalName,
                  t.roles[invitation.role].toLowerCase(),
                )}
              </Body>
              <Body muted>
                {t.home.expires(
                  shared.organizationType[invitation.organization.type],
                  formatDate(invitation.expiresAt, locale),
                )}
              </Body>
              <Row>
                <Button
                  title={t.home.accept}
                  loading={busyId === invitation.id}
                  disabled={busyId !== null}
                  onPress={() => void respond(invitation, 'accept')}
                />
                <Button
                  variant="secondary"
                  title={t.home.decline}
                  disabled={busyId !== null}
                  onPress={() => void respond(invitation, 'decline')}
                />
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      {drives ? (
        <>
          <Subheading>{t.home.myTrips}</Subheading>
          {driving.error && !driving.data ? (
            <LoadError onRetry={driving.reload} loading={driving.loading}>
              {driving.error.userMessage}
            </LoadError>
          ) : nextTrip ? (
            <>
              {tripCard(nextTrip, true)}
              {otherTrips.length ? (
                <CollapsibleSection
                  title={t.home.otherTrips(otherTrips.length)}
                  defaultOpen={otherTrips.length <= OTHER_TRIPS_OPEN_UP_TO}
                >
                  {otherTrips.map((trip) => tripCard(trip, false))}
                </CollapsibleSection>
              ) : null}
            </>
          ) : driving.data ? (
            <Body muted>{t.home.noTrips}</Body>
          ) : null}
        </>
      ) : null}

      <Subheading>{t.home.workWith}</Subheading>
      {organizations.error && !organizations.data ? (
        <LoadError onRetry={organizations.reload} loading={organizations.loading}>
          {organizations.error.userMessage}
        </LoadError>
      ) : organizations.data?.length ? (
        <Card>
          {organizations.data.map(({ organization, role }) => {
            // Independent drivers drive "with VTP": the line behind it is never shown (ADR-039).
            const name = organization.operatedByPlatform
              ? 'VTP'
              : (organization.tradeName ?? organization.legalName);
            return (
              <Row key={organization.id}>
                <InitialTile name={name} />
                <Body>{name}</Body>
                {organization.status === 'active' ? (
                  <Badge label={t.roles[role]} />
                ) : (
                  <Badge
                    label={t.organizationStatus[organization.status]}
                    tone={statusTone(organization.status)}
                  />
                )}
              </Row>
            );
          })}
          {activeMemberships.length ? (
            <Button
              title={t.home.openTools}
              variant="secondary"
              onPress={() => router.push('/work')}
            />
          ) : null}
        </Card>
      ) : organizations.data ? (
        <Body muted>{t.home.noOrganizations}</Body>
      ) : null}

      {needsProfilePhoto(user) ? (
        <Card>
          <Body>{t.home.photoPrompt}</Body>
          <Button
            variant="outline"
            icon="camera-outline"
            title={t.home.photoPromptButton}
            onPress={() => router.push('/more')}
          />
        </Card>
      ) : null}

      {/* Activity, level and advance: useful, but not what the driver opens the app for. */}
      {drives ? (
        <CollapsibleSection title={t.home.myActivity}>
          <DriverSummaryCard />
          <DriverLevelCard />
          <AdvanceCard />
        </CollapsibleSection>
      ) : (
        <>
          <DriverLevelCard />
          <AdvanceCard />
        </>
      )}

      <Subheading>{t.home.driveWithVtp}</Subheading>
      {application.data ? (
        <Card>
          <Row>
            <Body>{t.home.myApplication}</Body>
            <Badge
              label={t.applicationStatus[application.data.status]}
              tone={statusTone(application.data.status)}
            />
          </Row>
          <Button
            variant="secondary"
            title={t.home.viewApplication}
            onPress={() => router.push('/application')}
          />
        </Card>
      ) : noApplication ? (
        <Card>
          <Body>{t.home.wantToDrive}</Body>
          <Button
            title={t.home.startApplication}
            onPress={() => router.push('/application/edit')}
          />
        </Card>
      ) : application.error && !application.data && !offline ? (
        <LoadError onRetry={application.reload} loading={application.loading}>
          {application.error.userMessage}
        </LoadError>
      ) : null}
    </Screen>
  );
}
