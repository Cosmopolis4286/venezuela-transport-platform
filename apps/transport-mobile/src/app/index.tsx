import {
  APPLICATION_STATUS_LABELS,
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_STATUS_LABELS,
  ORGANIZATION_TYPE_LABELS,
  daysBetween,
  localTime,
  runsRoutes,
  type DriverTrip,
  type OpenDeparture,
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
  DeleteAccount,
  formatDate,
  Hero,
  Notice,
  NoticesOption,
  OptionCard,
  Row,
  Screen,
  statusTone,
  Subheading,
  SupportButton,
  NotificationPreferences,
  TelegramConnect,
  TermsPrompt,
  useApi,
  useAuth,
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl } from 'react-native';
import { AppLockToggle } from '@/components/app-lock-toggle';
import { DriverLevelCard } from '@/components/driver-level-card';
import { InitialTile, TripTimeline } from '@/components/trip-timeline';
import { DriverSummaryCard } from '@/components/driver-summary-card';
import { ProfilePhotoCard } from '@/components/profile-photo-card';
import { tripDay, tripFill, tripLoad } from '@/lib/driver-trip';
import { unsentWork } from '@/lib/local-data';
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
  const user = useCurrentUser();
  const { api, signOut, state } = useAuth();
  const outbox = useOutbox();
  const offline = state.status === 'signedIn' && state.offline === true;
  const organizations = useApi<OrganizationMembershipSummary[]>('/me/organizations');
  const invitations = useApi<ReceivedInvitation[]>('/me/invitations');
  const application = useApi<ProviderApplication>('/me/application');
  const drives = organizations.data?.some((m) => m.permissions.includes('trips.drive')) ?? false;
  const driving = useApi<DriverTrip[]>(drives ? '/me/driving' : null);
  const openDepartures = useApi<OpenDeparture[]>(drives ? '/me/driving/open' : null);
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
            ? `Ahora eres ${ORGANIZATION_ROLE_LABELS[invitation.role].toLowerCase()} en ${name}.`
            : `Rechazaste la invitación de ${name}.`,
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

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reloadAll()} />}
    >
      <Hero title={user.firstName ? `Hola, ${user.firstName}` : 'Hola'} />
      <ProfilePhotoCard />
      <TermsPrompt />
      {offline ? (
        <Banner tone="warning">
          Sin señal. Puedes validar boletos, marcar salida y llegada y anotar ventas en efectivo con
          lo guardado en el teléfono; se envía solo cuando vuelva la señal.
        </Banner>
      ) : null}
      {outbox.pending.length ? (
        <Banner tone="info">
          {outbox.pending.length === 1
            ? '1 registro hecho sin señal espera para enviarse.'
            : `${outbox.pending.length} registros hechos sin señal esperan para enviarse.`}
        </Banner>
      ) : null}
      {outbox.failed.length ? (
        <Card>
          <Subheading>No se pudo registrar</Subheading>
          {outbox.failed.map(({ item, message: why }) => (
            <Body key={item.id}>
              {item.label}: {why}
            </Body>
          ))}
          <Body muted>Avísale a tu despachador si hace falta corregirlo.</Body>
          <Button variant="secondary" title="Entendido" onPress={dismissFailed} />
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

      {invitations.data?.length ? (
        <>
          <Subheading>Invitaciones</Subheading>
          {invitations.data.map((invitation) => (
            <Card key={invitation.id}>
              <Body>
                {invitation.organization.tradeName ?? invitation.organization.legalName} te invita
                como {ORGANIZATION_ROLE_LABELS[invitation.role].toLowerCase()}.
              </Body>
              <Body muted>
                {ORGANIZATION_TYPE_LABELS[invitation.organization.type]} · vence el{' '}
                {formatDate(invitation.expiresAt)}
              </Body>
              <Row>
                <Button
                  title="Aceptar"
                  loading={busyId === invitation.id}
                  disabled={busyId !== null}
                  onPress={() => void respond(invitation, 'accept')}
                />
                <Button
                  variant="secondary"
                  title="Rechazar"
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
          <DriverSummaryCard />
          <Subheading>Mis viajes</Subheading>
          {driving.error && !driving.data ? (
            <Banner tone="error">{driving.error.userMessage}</Banner>
          ) : driving.data?.length ? (
            driving.data.map((trip) => (
              <Card key={trip.id}>
                <Row>
                  <InitialTile name={trip.route.name} />
                  <Body>{tripDay(trip)}</Body>
                </Row>
                <TripTimeline
                  departs={localTime(trip.departsAt)}
                  arrives={localTime(trip.arrivesAt)}
                  from={trip.from.name}
                  to={trip.to.name}
                  extraDays={daysBetween(trip.departsAt, trip.arrivesAt)}
                />
                <Body muted>{tripLoad(trip)}</Body>
                {tripFill(trip) ? <Banner tone="info">{tripFill(trip)}</Banner> : null}
                <Button
                  variant="secondary"
                  title="Ver pasajeros"
                  onPress={() =>
                    router.push({ pathname: '/trip/[tripId]', params: { tripId: trip.id } })
                  }
                />
              </Card>
            ))
          ) : driving.data ? (
            <Body muted>
              No tienes viajes asignados. Tu despachador te los asigna en el portal.
            </Body>
          ) : null}
        </>
      ) : null}

      <Subheading>Mis organizaciones</Subheading>
      {organizations.error && !organizations.data ? (
        <Banner tone="error">{organizations.error.userMessage}</Banner>
      ) : organizations.data?.length ? (
        organizations.data.map(({ organization, role, permissions }) => (
          <Card key={organization.id}>
            {organization.operatedByPlatform ? (
              // Independent drivers drive "with VTP": the line behind it is never shown (ADR-039).
              <>
                <Row>
                  <InitialTile name="VTP" />
                  <Body>VTP</Body>
                </Row>
                <Body muted>
                  Conductor independiente · {organization.type === 'moto_line' ? 'Moto' : 'Carro'}
                </Body>
              </>
            ) : (
              <>
                <Row>
                  <InitialTile name={organization.tradeName ?? organization.legalName} />
                  <Body>{organization.tradeName ?? organization.legalName}</Body>
                </Row>
                <Body muted>{ORGANIZATION_TYPE_LABELS[organization.type]}</Body>
                <Row>
                  <Badge label={ORGANIZATION_ROLE_LABELS[role]} />
                  <Badge
                    label={ORGANIZATION_STATUS_LABELS[organization.status]}
                    tone={statusTone(organization.status)}
                  />
                </Row>
              </>
            )}
            {/* Taxi and motorcycle lines ride on demand (ADR-028): their drivers take requests. */}
            {organization.status === 'active' &&
            (organization.type === 'taxi_line' || organization.type === 'moto_line') &&
            permissions.includes('trips.drive') ? (
              <Button
                title={
                  organization.type === 'moto_line' ? 'Solicitudes de moto' : 'Solicitudes de taxi'
                }
                onPress={() => router.push('/taxi')}
              />
            ) : null}
            {organization.status === 'active' &&
            !organization.operatedByPlatform &&
            runsRoutes(organization.type) &&
            permissions.includes('trips.drive') ? (
              <Button
                title="Ventas en efectivo"
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/cash',
                    params: {
                      organizationId: organization.id,
                      name: organization.tradeName ?? organization.legalName,
                    },
                  })
                }
              />
            ) : null}
            {organization.status === 'active' ? (
              <Button
                title="Mi credencial"
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/credential',
                    params: {
                      organizationId: organization.id,
                      name: organization.tradeName ?? organization.legalName,
                    },
                  })
                }
              />
            ) : null}
            {organization.status === 'active' &&
            (permissions.includes('credentials.verify') ||
              permissions.includes('vehicles.verify')) ? (
              <Button
                title="Escanear QR"
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/scanner',
                    params: {
                      organizationId: organization.id,
                      name: organization.tradeName ?? organization.legalName,
                      can: permissions.join(','),
                    },
                  })
                }
              />
            ) : null}
            {organization.status === 'active' && permissions.includes('operations.dispatch') ? (
              <Button
                title="Salidas del día"
                onPress={() =>
                  router.push({
                    pathname: '/operations',
                    params: {
                      organizationId: organization.id,
                      name: organization.tradeName ?? organization.legalName,
                    },
                  })
                }
              />
            ) : null}
            {organization.status === 'active' && permissions.includes('finance.view') ? (
              <Button
                title="Cobros de la línea"
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/finances',
                    params: {
                      organizationId: organization.id,
                      name: organization.tradeName ?? organization.legalName,
                      manage: permissions.includes('finance.manage') ? '1' : '0',
                    },
                  })
                }
              />
            ) : null}
            {organization.status === 'active' &&
            permissions.includes('reports.view') &&
            permissions.includes('bookings.view') ? (
              <Button
                title="Supervisión de hoy"
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/supervision',
                    params: {
                      organizationId: organization.id,
                      name: organization.tradeName ?? organization.legalName,
                    },
                  })
                }
              />
            ) : null}
            {organization.status === 'active' && permissions.includes('tickets.validate') ? (
              <Button
                title="Validar boletos"
                onPress={() =>
                  router.push({
                    pathname: '/scan',
                    params: {
                      organizationId: organization.id,
                      name: organization.tradeName ?? organization.legalName,
                    },
                  })
                }
              />
            ) : null}
          </Card>
        ))
      ) : organizations.data ? (
        <Body muted>
          Aún no trabajas con nadie. Si tu línea o empresa te invitó, la invitación aparece arriba;
          si quieres conducir por tu cuenta, envía tu solicitud.
        </Body>
      ) : null}

      <DriverLevelCard />

      <Subheading>Conduce con VTP</Subheading>
      {application.data ? (
        <Card>
          <Row>
            <Body>Mi solicitud</Body>
            <Badge
              label={APPLICATION_STATUS_LABELS[application.data.status]}
              tone={statusTone(application.data.status)}
            />
          </Row>
          {application.data.expiring.length ? (
            <Banner tone={application.data.expiring.some((e) => e.expired) ? 'error' : 'warning'}>
              {application.data.expiring.some((e) => e.expired)
                ? 'Tienes documentos vencidos: renuévalos para volver a recibir viajes.'
                : 'Tienes documentos por vencer: renuévalos con tiempo.'}
            </Banner>
          ) : null}
          <Button
            variant="secondary"
            title="Ver mi solicitud"
            onPress={() => router.push('/application')}
          />
        </Card>
      ) : noApplication ? (
        <Card>
          <Body>
            ¿Quieres conducir por tu cuenta con VTP, con tu carro o tu moto? Envía tus datos y
            documentos: los revisamos y, al aprobarlos, empiezas a recibir viajes.
          </Body>
          <Button title="Empezar solicitud" onPress={() => router.push('/application/edit')} />
        </Card>
      ) : application.error && !application.data && !offline ? (
        <Banner tone="error">{application.error.userMessage}</Banner>
      ) : null}

      {/* VenRuta option cards: the driver's everyday tools, one tap each. */}
      <Subheading>Herramientas</Subheading>
      <NoticesOption app="transport" onPress={() => router.push('/notices')} />
      {drives ? (
        <>
          <OptionCard
            icon="navigate"
            title="Voy saliendo"
            subtitle="Avisa a tus pasajeros que sales"
            onPress={() => router.push('/depart-now')}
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
      <OptionCard
        icon="cash"
        title="Mis cobros"
        subtitle="Lo que se te debe y lo que cobraste"
        onPress={() => router.push('/earnings')}
      />
      <OptionCard
        icon="trending-up"
        tone="brand"
        title="Mi ganancia"
        subtitle="Ingresos menos gastos"
        onPress={() => router.push('/profit')}
      />
      <OptionCard
        icon="car"
        title="Mi carro"
        subtitle="Mantenimiento y gastos"
        onPress={() => router.push('/maintenance')}
      />
      <OptionCard
        icon="warning"
        tone="brand"
        title="Estado de las vías"
        subtitle="Mira y reporta problemas del camino"
        onPress={() => router.push('/roads')}
      />
      <OptionCard
        icon="help-circle"
        title="Ayuda y soporte"
        subtitle="Preguntas, guías y novedades"
        onPress={() => router.push('/help')}
      />
      <AppLockToggle />
      <Button
        variant="secondary"
        title="Cerrar sesión"
        onPress={() => {
          const unsent = unsentWork();
          if (unsent === 0) return void signOut();
          // Without signal the sales, departures and boardings waiting here would be lost.
          Alert.alert(
            'Hay trabajo sin enviar',
            `Tienes ${unsent} ${unsent === 1 ? 'registro' : 'registros'} hechos sin señal que aún no se enviaron. Si cierras sesión ahora se pierden. Espera a tener señal o cierra de todos modos.`,
            [
              { text: 'Esperar', style: 'cancel' },
              {
                text: 'Cerrar de todos modos',
                style: 'destructive',
                onPress: () => void signOut(),
              },
            ],
          );
        }}
      />
      <NotificationPreferences app="transport" />
      <TelegramConnect app="transport" />
      <DeleteAccount />
      <SupportButton />
    </Screen>
  );
}
