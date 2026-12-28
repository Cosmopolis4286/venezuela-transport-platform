import { runsRoutes, type OrganizationMembershipSummary } from '@vtp/shared-types';
import { Button, ListGroup, ListItem } from '@vtp/mobile-core';
import { router } from 'expo-router';
import { useT } from '@/i18n/use-t';

/**
 * What a member can do for one organization, as buttons. Each button needs the same permission it
 * needed on the home screen (the API checks it again on every call), and only an active
 * organization has any: one still in review or suspended has no work to open yet.
 */
export function OrganizationTools({ membership }: { membership: OrganizationMembershipSummary }) {
  const { t } = useT();
  const { organization, permissions } = membership;
  const can = (permission: string) => (permissions as string[]).includes(permission);
  const name = organization.tradeName ?? organization.legalName;
  const forThisOrganization = { organizationId: organization.id, name };
  if (organization.status !== 'active') return null;
  const taxiLine = organization.type === 'taxi_line' || organization.type === 'moto_line';
  const taxiLabel = organization.type === 'moto_line' ? t.tools.motoRequests : t.tools.taxiRequests;
  // What is done on the move is big and first; the rest is a grouped list with icons.
  const rows = [
    can('operations.dispatch') ? (
      <ListItem
        key="day"
        icon="calendar-outline"
        title={t.tools.dayDepartures}
        onPress={() => router.push({ pathname: '/operations', params: forThisOrganization })}
      />
    ) : null,
    !organization.operatedByPlatform && runsRoutes(organization.type) && can('trips.drive') ? (
      <ListItem
        key="cash"
        icon="cash-outline"
        title={t.tools.cash}
        onPress={() => router.push({ pathname: '/cash', params: forThisOrganization })}
      />
    ) : null,
    can('finance.view') ? (
      <ListItem
        key="finances"
        icon="stats-chart-outline"
        title={t.tools.finances}
        onPress={() =>
          router.push({
            pathname: '/finances',
            params: { ...forThisOrganization, manage: can('finance.manage') ? '1' : '0' },
          })
        }
      />
    ) : null,
    can('reports.view') && can('bookings.view') ? (
      <ListItem
        key="supervision"
        icon="eye-outline"
        title={t.tools.supervision}
        onPress={() => router.push({ pathname: '/supervision', params: forThisOrganization })}
      />
    ) : null,
    can('credentials.verify') || can('vehicles.verify') ? (
      <ListItem
        key="scanner"
        icon="qr-code-outline"
        title={t.tools.scanQr}
        onPress={() =>
          router.push({
            pathname: '/scanner',
            params: { ...forThisOrganization, can: permissions.join(',') },
          })
        }
      />
    ) : null,
    <ListItem
      key="credential"
      icon="id-card-outline"
      title={t.tools.credential}
      onPress={() => router.push({ pathname: '/credential', params: forThisOrganization })}
    />,
  ];
  return (
    <>
      {/* Taxi and motorcycle lines ride on demand (ADR-028): their drivers take requests. */}
      {taxiLine && can('trips.drive') ? (
        <Button title={taxiLabel} icon="car" size="large" onPress={() => router.push('/taxi')} />
      ) : null}
      {can('tickets.validate') ? (
        <Button
          title={t.tools.validate}
          icon="qr-code"
          size="large"
          onPress={() => router.push({ pathname: '/scan', params: forThisOrganization })}
        />
      ) : null}
      <ListGroup>{rows}</ListGroup>
    </>
  );
}
