import {
  ORGANIZATION_TYPE_LABELS,
  type OpenDeparture,
  type OrganizationMembershipSummary,
} from '@vtp/shared-types';
import { Banner, Body, Card, OptionCard, Row, Screen, Subheading, useApi } from '@vtp/mobile-core';
import { router } from 'expo-router';
import { useCallback } from 'react';
import { RefreshControl } from 'react-native';
import { InitialTile } from '@/components/trip-timeline';
import { OrganizationTools } from '@/components/organization-tools';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/**
 * «Trabajo» of the bottom bar: what the person does for the organizations they work with, one tap
 * from anywhere. The tools of each organization keep the permission each one needed on the home
 * screen, where they used to be.
 */
export default function Work() {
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
        <Banner tone="error">{organizations.error.userMessage}</Banner>
      ) : null}
      {drives ? (
        <>
          <Subheading>Mi turno</Subheading>
          <OptionCard
            icon="navigate"
            title="Voy saliendo"
            subtitle="Avisa a tus pasajeros que sales"
            onPress={() => router.push('/depart-now')}
          />
          <OptionCard
            icon="map"
            title="Mi localidad no está"
            subtitle="Márcala en el mapa y VTP la revisa"
            onPress={() => router.push('/locality')}
          />
          {openDepartures.data?.length ? (
            <OptionCard
              icon="calendar"
              title="Salidas libres"
              subtitle={`${openDepartures.data.length} sin conductor: toma la que te sirva`}
              onPress={() => router.push('/open-departures')}
            />
          ) : null}
          <OptionCard
            icon="camera"
            tone="brand"
            title="Mi foto"
            subtitle="La que ven los pasajeros"
            onPress={() => router.push('/photo')}
          />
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
                ? `Conductor independiente · ${organization.type === 'moto_line' ? 'Moto' : 'Carro'}`
                : ORGANIZATION_TYPE_LABELS[organization.type]}
            </Body>
            <OrganizationTools membership={membership} />
          </Card>
        );
      })}
      {organizations.data && active.length === 0 ? (
        <Body muted>Aún no trabajas con ninguna organización activa.</Body>
      ) : null}
    </Screen>
  );
}
