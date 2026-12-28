import { runsRoutes, type OrganizationMembershipSummary } from '@vtp/shared-types';
import { Button } from '@vtp/mobile-core';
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
  return (
    <>
      {/* Taxi and motorcycle lines ride on demand (ADR-028): their drivers take requests. */}
      {taxiLine && can('trips.drive') ? (
        <Button
          title={organization.type === 'moto_line' ? t.tools.motoRequests : t.tools.taxiRequests}
          onPress={() => router.push('/taxi')}
        />
      ) : null}
      {can('operations.dispatch') ? (
        <Button
          title={t.tools.dayDepartures}
          onPress={() => router.push({ pathname: '/operations', params: forThisOrganization })}
        />
      ) : null}
      {can('tickets.validate') ? (
        <Button
          title={t.tools.validate}
          onPress={() => router.push({ pathname: '/scan', params: forThisOrganization })}
        />
      ) : null}
      {!organization.operatedByPlatform && runsRoutes(organization.type) && can('trips.drive') ? (
        <Button
          title={t.tools.cash}
          variant="secondary"
          onPress={() => router.push({ pathname: '/cash', params: forThisOrganization })}
        />
      ) : null}
      {can('finance.view') ? (
        <Button
          title={t.tools.finances}
          variant="secondary"
          onPress={() =>
            router.push({
              pathname: '/finances',
              params: { ...forThisOrganization, manage: can('finance.manage') ? '1' : '0' },
            })
          }
        />
      ) : null}
      {can('reports.view') && can('bookings.view') ? (
        <Button
          title={t.tools.supervision}
          variant="secondary"
          onPress={() => router.push({ pathname: '/supervision', params: forThisOrganization })}
        />
      ) : null}
      {can('credentials.verify') || can('vehicles.verify') ? (
        <Button
          title={t.tools.scanQr}
          variant="secondary"
          onPress={() =>
            router.push({
              pathname: '/scanner',
              params: { ...forThisOrganization, can: permissions.join(',') },
            })
          }
        />
      ) : null}
      <Button
        title={t.tools.credential}
        variant="secondary"
        onPress={() => router.push({ pathname: '/credential', params: forThisOrganization })}
      />
    </>
  );
}
