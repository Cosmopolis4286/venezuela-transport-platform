import { type OpenDeparture, type OrganizationMembershipSummary } from '@vtp/shared-types';
import {
  Body,
  Button,
  Card,
  Heading,
  ListGroup,
  ListItem,
  LoadError,
  Row,
  Screen,
  SectionLabel,
  useApi,
} from '@vtp/mobile-core';
import { router } from 'expo-router';
import { useCallback } from 'react';
import { RefreshControl } from 'react-native';
import { useT } from '@/i18n/use-t';
import { InitialTile } from '@/components/trip-timeline';
import { OrganizationTools } from '@/components/organization-tools';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/**
 * «Trabajo» of the bottom bar: what the person does for the organizations they work with, one tap
 * from anywhere. The tools of each organization keep the permission each one needed on the home
 * screen, where they used to be.
 */
export default function Work() {
  const { t, shared } = useT();
  const organizations = useApi<OrganizationMembershipSummary[]>('/me/organizations');
  const drives = organizations.data?.some((m) => m.permissions.includes('trips.drive')) ?? false;
  const openDepartures = useApi<OpenDeparture[]>(drives ? '/me/driving/open' : null);
  const { reload: reloadOrganizations } = organizations;
  const { reload: reloadOpen } = openDepartures;
  const reloadAll = useCallback(async () => {
    await Promise.all([reloadOrganizations(), reloadOpen()]);
  }, [reloadOrganizations, reloadOpen]);
  useRefreshOnFocus(reloadAll);

  const active = organizations.data?.filter((m) => m.organization.status === 'active') ?? [];
  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={organizations.loading} onRefresh={() => void reloadAll()} />
      }
    >
      {organizations.error && !organizations.data ? (
        <LoadError onRetry={organizations.reload} loading={organizations.loading}>
          {organizations.error.userMessage}
        </LoadError>
      ) : null}
      <Heading>{t.tabs.work}</Heading>
      {drives ? (
        <>
          {/* The one thing a driver does every trip: big, first and alone. */}
          <Card>
            <SectionLabel>{t.work.myShift}</SectionLabel>
            <Button
              title={t.work.leaving}
              icon="navigate"
              size="large"
              onPress={() => router.push('/depart-now')}
            />
            <Body muted>{t.work.leavingHint}</Body>
          </Card>
          <ListGroup>
            <ListItem
              icon="map-outline"
              title={t.work.locality}
              subtitle={t.work.localityHint}
              onPress={() => router.push('/locality')}
            />
            {openDepartures.data?.length ? (
              <ListItem
                icon="calendar-outline"
                title={t.work.openDepartures}
                subtitle={t.work.openDeparturesHint(openDepartures.data.length)}
                onPress={() => router.push('/open-departures')}
              />
            ) : null}
            <ListItem
              icon="camera-outline"
              title={t.work.photo}
              subtitle={t.work.photoHint}
              onPress={() => router.push('/photo')}
            />
          </ListGroup>
        </>
      ) : null}
      {active.map((membership) => {
        const { organization } = membership;
        const name = organization.operatedByPlatform
          ? 'VTP'
          : (organization.tradeName ?? organization.legalName);
        return (
          <Card key={organization.id}>
            <Row>
              <InitialTile name={name} />
              <Body>{name}</Body>
            </Row>
            <Body muted>
              {organization.operatedByPlatform
                ? t.independentDriver(organization.type === 'moto_line')
                : shared.organizationType[organization.type]}
            </Body>
            <OrganizationTools membership={membership} />
          </Card>
        );
      })}
      {organizations.data && active.length === 0 ? (
        <Body muted>{t.work.noOrganizations}</Body>
      ) : null}
    </Screen>
  );
}
