import {
  ACCESS_CODE_STATUS_LABELS,
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_TYPE_LABELS,
  ROLES_BY_ORGANIZATION_TYPE,
  ROUTE_STATUS_LABELS,
  roleHasPermission,
  TRANSPORT_MODE_LABELS,
  VEHICLE_AVAILABILITY_LABELS,
  MANUAL_RATE_CURRENCIES,
  runsRoutes,
  type AccessCode,
  type DriverPhotoForReview,
  type ExchangeRate,
  type FleetVehicle,
  type OrganizationInvitation,
  type OrganizationMember,
  type OrganizationType,
  type RateCurrency,
  type RouteSummary,
  type SeatLayout,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { OrgDashboard, dashboardDate } from '@/components/portal/org-dashboard';
import { OrgHeader, OrgQuickActions, type OrgQuickAction } from '@/components/portal/org-header';
import { DriverPhotoQueue } from '@/components/portal/driver-photo-queue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { ORGANIZATION_STATUS_LABELS, formatDate, statusVariant } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import {
  changeMemberRole,
  createAccessCode,
  inviteMember,
  removeMember,
  revokeAccessCode,
  reviewDriverPhoto,
  revokeInvitation,
} from '../../actions';
import { saveExchangeRates } from './exchange-rates/actions';
import { OfficialRate } from '@/components/portal/official-rate';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function OrganizationPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Organization params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Organization({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  // A page the member's role cannot open sends them back here (organization-access.ts).
  const denied = (await searchParams).denied === '1';
  const membership = await requireOrganizationPermission(organizationId);
  const { organization, role, permissions } = membership;
  const canViewMembers = permissions.includes('members.view');
  const canManage = permissions.includes('members.manage');
  const teamCount = canViewMembers
    ? (await apiFetch<OrganizationMember[]>(`/organizations/${organizationId}/members`)).length
    : null;

  const name = organization.tradeName ?? organization.legalName;
  return (
    <>
      <div className="flex flex-col gap-3">
        <OrgHeader
          title={runsRoutes(organization.type) ? 'Panel de transporte' : 'Organización'}
          name={name}
          date={dashboardDate()}
          statusLabel={ORGANIZATION_STATUS_LABELS[organization.status]}
          statusTone={statusVariant(organization.status)}
          operatedByPlatform={organization.operatedByPlatform}
          typeLabel={ORGANIZATION_TYPE_LABELS[organization.type]}
          legalName={organization.legalName}
          rif={organization.rif}
          city={organization.city ?? null}
          roleLabel={ORGANIZATION_ROLE_LABELS[role]}
          brandLogoUrl={organization.brandLogoUrl}
          organizationType={organization.type}
        />
        {denied ? (
          <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm">
            Tu rol ({ORGANIZATION_ROLE_LABELS[role]}) no permite abrir esa sección. Pídele al dueño
            o a un administrador de la organización que cambie tu rol si la necesitas.
          </p>
        ) : null}
        {organization.status === 'pending_review' ? (
          <p className="text-sm text-muted-foreground">
            La administración está revisando esta organización. Mientras tanto puedes invitar a tu
            equipo.{' '}
            <Link
              className="font-medium underline"
              href={`/portal/organizations/${organization.id}/start`}
            >
              Ver los primeros pasos
            </Link>
            .
          </p>
        ) : null}
      </div>

      {runsRoutes(organization.type) ? (
        <QuickActions base={`/portal/organizations/${organization.id}`} permissions={permissions} />
      ) : null}

      {runsRoutes(organization.type) &&
      (permissions.includes('bookings.view') || permissions.includes('reports.view')) ? (
        <Suspense fallback={<LoadingBlock />}>
          <OrgDashboard membership={membership} />
        </Suspense>
      ) : (
        <PortalStats>
          <PortalStat label="Estado" value={ORGANIZATION_STATUS_LABELS[organization.status]} />
          <PortalStat label="Tu rol" value={ORGANIZATION_ROLE_LABELS[role]} />
          <PortalStat label="Tipo" value={ORGANIZATION_TYPE_LABELS[organization.type]} />
          {teamCount !== null ? (
            <PortalStat label="Equipo" value={teamCount} note="personas" />
          ) : null}
        </PortalStats>
      )}

      {runsRoutes(organization.type) && permissions.includes('operations.dispatch') ? (
        <Suspense fallback={null}>
          <StoppedVehicles organizationId={organization.id} />
        </Suspense>
      ) : null}

      {runsRoutes(organization.type) ? (
        <Routes
          organizationId={organization.id}
          canManage={permissions.includes('routes.manage')}
        />
      ) : null}
      {runsRoutes(organization.type) ? (
        <ExchangeRates
          organizationId={organization.id}
          canManage={permissions.includes('routes.manage')}
        />
      ) : null}
      {/* Motorcycles carry one passenger: no seat maps. */}
      {runsRoutes(organization.type) && organization.type !== 'moto_line' ? (
        <SeatLayouts
          organizationId={organization.id}
          canManage={permissions.includes('fleet.manage')}
        />
      ) : null}
      {runsRoutes(organization.type) ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>Vehículos</CardTitle>
                <CardDescription>
                  {organization.type === 'moto_line'
                    ? 'Placas de las motos y sus documentos.'
                    : 'Placas de las unidades y su mapa de puestos.'}
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/portal/organizations/${organization.id}/vehicles`}>
                  Ver vehículos
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {canViewMembers ? (
        <Members
          organizationId={organization.id}
          type={organization.type}
          canManage={canManage}
          myRole={role}
        />
      ) : null}
      {canManage &&
      ROLES_BY_ORGANIZATION_TYPE[organization.type].some((r) =>
        roleHasPermission(r, 'trips.drive'),
      ) ? (
        <DriverPhotos organizationId={organization.id} />
      ) : null}
      {canManage ? (
        <>
          <Invite
            organizationId={organization.id}
            type={organization.type}
            isOwner={role === 'owner'}
          />
          {ROLES_BY_ORGANIZATION_TYPE[organization.type].includes('driver') ? (
            <AccessCodes organizationId={organization.id} />
          ) : null}
        </>
      ) : null}
      {!canViewMembers ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardDescription>
              Tu rol no permite gestionar el equipo de esta organización.
            </CardDescription>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

/** Selfies of the organization's drivers waiting for review (ADR-053). */
/** The things an operator does every day, one tap away, only those the role may open. */
function QuickActions({ base, permissions }: { base: string; permissions: readonly string[] }) {
  const all: (OrgQuickAction & { permission: string })[] = [
    {
      permission: 'operations.dispatch',
      key: 'dispatch',
      label: 'Despachar viajes',
      href: `${base}/dispatch`,
    },
    {
      permission: 'bookings.view',
      key: 'trips',
      label: 'Viajes y reservas',
      href: `${base}/trips`,
    },
    { permission: 'routes.manage', key: 'routes', label: 'Crear ruta', href: `${base}/routes/new` },
    {
      permission: 'bookings.view',
      key: 'problems',
      label: 'Problemas reportados',
      href: `${base}/problems`,
    },
    { permission: 'finance.view', key: 'payments', label: 'Pagos', href: `${base}/payments` },
    { permission: 'reports.view', key: 'reports', label: 'Reportes', href: `${base}/reports` },
  ];
  return (
    <OrgQuickActions actions={all.filter((action) => permissions.includes(action.permission))} />
  );
}

async function DriverPhotos({ organizationId }: { organizationId: string }) {
  const photos = await apiFetch<DriverPhotoForReview[]>(
    `/organizations/${organizationId}/driver-photos`,
  );
  return (
    <DriverPhotoQueue
      photos={photos}
      photoHref={(id) => `/portal/organizations/${organizationId}/driver-photos/${id}`}
      action={reviewDriverPhoto}
      hidden={{ organizationId }}
    />
  );
}

async function Routes({
  organizationId,
  canManage,
}: {
  organizationId: string;
  canManage: boolean;
}) {
  const routes = await apiFetch<RouteSummary[]>(`/organizations/${organizationId}/routes`);
  return (
    <Card id="rutas">
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle>Rutas ({routes.length})</CardTitle>
            <CardDescription>Recorridos, precios y horarios que ven los pasajeros.</CardDescription>
          </div>
          {canManage ? (
            <Button asChild size="sm">
              <Link href={`/portal/organizations/${organizationId}/routes/new`}>Nueva ruta</Link>
            </Button>
          ) : null}
        </div>
        {routes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay rutas.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {routes.map((route) => (
              <li key={route.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/portal/organizations/${organizationId}/routes/${route.id}`}
                      className="font-medium hover:underline"
                    >
                      {route.name}
                    </Link>
                    <Badge
                      variant={statusVariant(route.status === 'draft' ? 'pending' : route.status)}
                    >
                      {ROUTE_STATUS_LABELS[route.status]}
                    </Badge>
                    <Badge variant="outline">{TRANSPORT_MODE_LABELS[route.mode]}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {route.origin.city} → {route.destination.city} · {route.stopCount} paradas ·{' '}
                    {route.scheduleCount} horarios
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const RATE_LABELS: Record<RateCurrency, string> = {
  VES: 'Bolívares (Bs.) por dólar — pago móvil y transferencia',
  BRL: 'Reales (R$) por dólar — PIX',
};

/** The rates the platform converts this operator's fares with when passengers pay. */
async function ExchangeRates({
  organizationId,
  canManage,
}: {
  organizationId: string;
  canManage: boolean;
}) {
  const rates = await apiFetch<ExchangeRate[]>(`/organizations/${organizationId}/exchange-rates`);
  const rateFor = (currency: RateCurrency) => rates.find((r) => r.currency === currency);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Tasas de cambio</CardTitle>
          <CardDescription>
            Con ellas se convierten tus precios al cobrar. Los bolívares usan siempre la tasa
            oficial del BCV y los reales (PIX) la oficial del Banco Central do Brasil; USDT se cobra
            1:1 con el dólar. La tasa en reales que escribas aquí solo se usa cuando no hay una
            oficial reciente; sin ninguna, PIX no se ofrece. El monto se fija cuando el pasajero
            elige cómo pagar.
          </CardDescription>
        </div>
        <OfficialRate />
        <ActionForm action={saveExchangeRates} hidden={{ organizationId }}>
          <div className="grid gap-3 sm:grid-cols-2">
            {MANUAL_RATE_CURRENCIES.map((currency) => {
              const rate = rateFor(currency);
              return canManage ? (
                <Field key={currency} label={RATE_LABELS[currency]} htmlFor={`rate-${currency}`}>
                  <Input
                    id={`rate-${currency}`}
                    name={`rate:${currency}`}
                    inputMode="decimal"
                    defaultValue={rate ? String(Number(rate.unitsPerUsd)) : ''}
                    placeholder="Sin tasa"
                  />
                </Field>
              ) : (
                <p key={currency} className="text-sm">
                  {RATE_LABELS[currency]}:{' '}
                  {rate ? (
                    String(Number(rate.unitsPerUsd))
                  ) : (
                    <span className="text-muted-foreground">sin tasa</span>
                  )}
                </p>
              );
            })}
          </div>
          {rates.length ? (
            <p className="text-xs text-muted-foreground">
              Actualizadas el {formatDate(rates[0]!.updatedAt)}
            </p>
          ) : null}
          {canManage ? (
            <div>
              <SubmitButton>Guardar tasas</SubmitButton>
            </div>
          ) : null}
        </ActionForm>
      </CardContent>
    </Card>
  );
}

/** Units that do not run today (broken down or in maintenance), so nobody assigns them (ADR-150). */
async function StoppedVehicles({ organizationId }: { organizationId: string }) {
  const vehicles = await apiFetch<FleetVehicle[]>(`/organizations/${organizationId}/vehicles`);
  const stopped = vehicles.filter((v) => v.active && v.availability !== 'available');
  if (stopped.length === 0) return null;
  return (
    <Card className="border-destructive/40">
      <CardContent className="flex flex-col gap-3 p-6">
        <CardTitle>Unidades paradas ({stopped.length})</CardTitle>
        <ul className="flex flex-col gap-1 text-sm">
          {stopped.map((vehicle) => (
            <li key={vehicle.id}>
              <span className="font-medium">{vehicle.plate}</span> ·{' '}
              {VEHICLE_AVAILABILITY_LABELS[vehicle.availability]}
              {vehicle.availabilityNote ? `: ${vehicle.availabilityNote}` : ''}
            </li>
          ))}
        </ul>
        <Link
          href={`/portal/organizations/${organizationId}/vehicles`}
          className="text-sm text-primary hover:underline"
        >
          Cambiar el estado en «Vehículos»
        </Link>
      </CardContent>
    </Card>
  );
}

async function SeatLayouts({
  organizationId,
  canManage,
}: {
  organizationId: string;
  canManage: boolean;
}) {
  const layouts = await apiFetch<SeatLayout[]>(`/organizations/${organizationId}/seat-layouts`);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle>Mapas de puestos ({layouts.length})</CardTitle>
            <CardDescription>
              La distribución de cada tipo de unidad, para que los pasajeros elijan su puesto.
            </CardDescription>
          </div>
          {canManage ? (
            <Button asChild size="sm" variant="outline">
              <Link href={`/portal/organizations/${organizationId}/seat-layouts/new`}>
                Nuevo mapa
              </Link>
            </Button>
          ) : null}
        </div>
        {layouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay mapas de puestos.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {layouts.map((layout) => (
              <li
                key={layout.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <Link
                  href={`/portal/organizations/${organizationId}/seat-layouts/${layout.id}`}
                  className="font-medium hover:underline"
                >
                  {layout.name}
                </Link>
                <span className="text-sm text-muted-foreground">
                  {layout.capacity} puestos · {layout.scheduleCount} horarios
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** Owners assign any role; admins only the operating staff (the API enforces the same). */
function roleOptions(type: OrganizationType, isOwner: boolean) {
  return ROLES_BY_ORGANIZATION_TYPE[type].filter(
    (r) => isOwner || (r !== 'owner' && r !== 'admin'),
  );
}

async function Members({
  organizationId,
  type,
  canManage,
  myRole,
}: {
  organizationId: string;
  type: OrganizationType;
  canManage: boolean;
  myRole: string;
}) {
  const members = await apiFetch<OrganizationMember[]>(`/organizations/${organizationId}/members`);
  const isOwner = myRole === 'owner';
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <CardTitle>Equipo ({members.length})</CardTitle>
        <ul className="flex flex-col divide-y">
          {members.map((member) => {
            const name =
              [member.firstName, member.lastName].filter(Boolean).join(' ') ||
              member.email ||
              member.phone ||
              'Sin nombre';
            const editable =
              canManage && (isOwner || (member.role !== 'owner' && member.role !== 'admin'));
            return (
              <li
                key={member.userId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-medium">{name}</p>
                  <p className="text-sm text-muted-foreground">
                    {[member.email, member.phone].filter(Boolean).join(' · ') ||
                      (member.codeOnly ? 'Sin correo (entra con código)' : '')}{' '}
                    · desde {formatDate(member.joinedAt)}
                  </p>
                </div>
                {editable ? (
                  <div className="flex flex-wrap items-start gap-2">
                    <ActionForm
                      action={changeMemberRole}
                      hidden={{ organizationId, userId: member.userId }}
                      className="flex-row"
                    >
                      <div className="flex gap-2">
                        <Select
                          name="role"
                          defaultValue={member.role}
                          aria-label="Rol"
                          className="w-44"
                        >
                          {roleOptions(type, isOwner).map((r) => (
                            <option key={r} value={r}>
                              {ORGANIZATION_ROLE_LABELS[r]}
                            </option>
                          ))}
                        </Select>
                        <SubmitButton size="sm" variant="outline">
                          Cambiar
                        </SubmitButton>
                      </div>
                    </ActionForm>
                    <ActionForm
                      action={removeMember}
                      hidden={{ organizationId, userId: member.userId }}
                    >
                      <SubmitButton size="sm" variant="ghost">
                        Quitar
                      </SubmitButton>
                    </ActionForm>
                    {member.codeOnly && member.role === 'driver' ? (
                      <ActionForm
                        action={createAccessCode}
                        hidden={{
                          organizationId,
                          userId: member.userId,
                          firstName: member.firstName ?? '',
                          lastName: member.lastName ?? '',
                        }}
                      >
                        <SubmitButton size="sm" variant="outline">
                          Nuevo código
                        </SubmitButton>
                      </ActionForm>
                    ) : null}
                  </div>
                ) : (
                  <Badge variant="outline">{ORGANIZATION_ROLE_LABELS[member.role]}</Badge>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

async function Invite({
  organizationId,
  type,
  isOwner,
}: {
  organizationId: string;
  type: OrganizationType;
  isOwner: boolean;
}) {
  const invitations = await apiFetch<OrganizationInvitation[]>(
    `/organizations/${organizationId}/invitations`,
  );
  const pending = invitations.filter((i) => i.status === 'pending');
  return (
    <Card id="equipo">
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Invitar a tu equipo</CardTitle>
          <CardDescription>
            Tus conductores y tu personal entran solo por invitación tuya: no se postulan ni ven tu
            empresa en ningún buscador. Por correo les llega un aviso; entran a la app VTP
            Transportistas (o al portal) con ese correo y aceptan. Por teléfono, solo la ven si ya
            verificaron ese número en su cuenta. Vence en 7 días.
          </CardDescription>
        </div>
        <ActionForm action={inviteMember} hidden={{ organizationId }} resetOnSuccess>
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr_12rem_auto] sm:items-end">
            <Field label="Por" htmlFor="contactKind">
              <Select id="contactKind" name="contactKind" defaultValue="email">
                <option value="phone">Teléfono</option>
                <option value="email">Correo</option>
              </Select>
            </Field>
            <Field label="Teléfono o correo" htmlFor="destination">
              <Input
                id="destination"
                name="destination"
                maxLength={254}
                minLength={3}
                required
                placeholder="0414-1234567"
              />
            </Field>
            <Field label="Rol" htmlFor="role">
              <Select
                id="role"
                name="role"
                defaultValue={type === 'terminal' ? 'inspector' : 'driver'}
              >
                {roleOptions(type, isOwner).map((r) => (
                  <option key={r} value={r}>
                    {ORGANIZATION_ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
            </Field>
            <SubmitButton>Invitar</SubmitButton>
          </div>
        </ActionForm>
        {pending.length > 0 ? (
          <ul className="flex flex-col divide-y border-t">
            {pending.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <span>
                  {invitation.destination} · {ORGANIZATION_ROLE_LABELS[invitation.role]} · vence{' '}
                  {formatDate(invitation.expiresAt)}
                </span>
                <ActionForm
                  action={revokeInvitation}
                  hidden={{ organizationId, invitationId: invitation.id }}
                >
                  <SubmitButton size="sm" variant="ghost">
                    Revocar
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

async function AccessCodes({ organizationId }: { organizationId: string }) {
  const codes = await apiFetch<AccessCode[]>(`/organizations/${organizationId}/access-codes`);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Conductor sin correo</CardTitle>
          <CardDescription>
            Para un conductor que no usa correo: genera un código, dáselo en persona o por WhatsApp
            (sin datos bancarios) y lo escribe una sola vez en la app VTP Transportistas, en «Tengo
            un código de acceso». Después la sesión queda en su teléfono. Si pierde el teléfono, usa
            «Nuevo código» en su fila del equipo. El código se muestra una sola vez.
          </CardDescription>
        </div>
        <ActionForm action={createAccessCode} hidden={{ organizationId }} resetOnSuccess>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Nombre" htmlFor="codeFirstName">
              <Input id="codeFirstName" name="firstName" required maxLength={60} />
            </Field>
            <Field label="Apellido" htmlFor="codeLastName">
              <Input id="codeLastName" name="lastName" required maxLength={60} />
            </Field>
            <SubmitButton>Generar código</SubmitButton>
          </div>
        </ActionForm>
        {codes.length > 0 ? (
          <ul className="flex flex-col divide-y border-t">
            {codes.map((code) => (
              <li
                key={code.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <span>
                  {code.firstName} {code.lastName} · {ACCESS_CODE_STATUS_LABELS[code.status]} ·
                  vence {formatDate(code.expiresAt)}
                </span>
                {code.status === 'pending' ? (
                  <ActionForm
                    action={revokeAccessCode}
                    hidden={{ organizationId, codeId: code.id }}
                  >
                    <SubmitButton size="sm" variant="ghost">
                      Anular
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
