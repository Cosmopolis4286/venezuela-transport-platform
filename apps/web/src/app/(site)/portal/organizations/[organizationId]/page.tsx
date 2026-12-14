import {
  ACCESS_CODE_STATUS_LABELS,
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_TYPE_LABELS,
  ROLES_BY_ORGANIZATION_TYPE,
  ROUTE_STATUS_LABELS,
  roleHasPermission,
  TRANSPORT_MODE_LABELS,
  MANUAL_RATE_CURRENCIES,
  runsRoutes,
  type AccessCode,
  type DriverPhotoForReview,
  type ExchangeRate,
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

export default function OrganizationPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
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
  const { organization, role, permissions } = await requireOrganizationPermission(organizationId);
  const canViewMembers = permissions.includes('members.view');
  const canManage = permissions.includes('members.manage');
  const teamCount = canViewMembers
    ? (await apiFetch<OrganizationMember[]>(`/organizations/${organizationId}/members`)).length
    : null;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/portal" className="text-sm text-muted-foreground hover:underline">
          ← Mis organizaciones
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">
            {organization.tradeName ?? organization.legalName}
          </h1>
          <Badge variant={statusVariant(organization.status)}>
            {ORGANIZATION_STATUS_LABELS[organization.status]}
          </Badge>
          {organization.operatedByPlatform ? (
            <Badge variant="outline">Línea de independientes · operada por VTP</Badge>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {ORGANIZATION_TYPE_LABELS[organization.type]} · {organization.legalName} · RIF{' '}
          {organization.rif}
          {organization.city ? ` · ${organization.city}` : ''} · Tu rol:{' '}
          {ORGANIZATION_ROLE_LABELS[role]}
        </p>
        {denied ? (
          <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm">
            Tu rol ({ORGANIZATION_ROLE_LABELS[role]}) no permite abrir esa sección. Pídele al dueño
            o a un administrador de la organización que cambie tu rol si la necesitas.
          </p>
        ) : null}
        {organization.status === 'pending_review' ? (
          <p className="text-sm text-muted-foreground">
            La administración está revisando esta organización. Mientras tanto puedes invitar a tu
            equipo.
          </p>
        ) : null}
      </div>

      <PortalStats>
        <PortalStat label="Estado" value={ORGANIZATION_STATUS_LABELS[organization.status]} />
        <PortalStat label="Tu rol" value={ORGANIZATION_ROLE_LABELS[role]} />
        <PortalStat label="Tipo" value={ORGANIZATION_TYPE_LABELS[organization.type]} />
        {teamCount !== null ? (
          <PortalStat label="Equipo" value={teamCount} note="personas" />
        ) : null}
      </PortalStats>

      {runsRoutes(organization.type) && permissions.includes('bookings.view') ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>Viajes y pasajeros</CardTitle>
                <CardDescription>
                  Reservas de cada salida y lista de pasajeros para abordar.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/portal/organizations/${organization.id}/trips`}>Ver viajes</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {runsRoutes(organization.type) && permissions.includes('bookings.view') ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>Problemas reportados</CardTitle>
                <CardDescription>
                  Lo que los pasajeros cuentan de sus viajes (cobros de más, rutas incompletas…) y
                  tu respuesta.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/portal/organizations/${organization.id}/problems`}>
                  Ver problemas
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {organization.type === 'taxi_line' || organization.type === 'moto_line' ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>
                  {organization.type === 'taxi_line' ? 'Taxis' : 'Mototaxis bajo demanda'}
                </CardTitle>
                <CardDescription>
                  {organization.type === 'taxi_line'
                    ? 'Terminales donde opera la línea, tarifas por tramo y solicitudes de los pasajeros.'
                    : 'Tarifas por tramo y solicitudes de los pasajeros.'}
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/portal/organizations/${organization.id}/taxi`}>Abrir taxis</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {runsRoutes(organization.type) && permissions.includes('reports.view') ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>Reportes</CardTitle>
                <CardDescription>
                  Ventas por ruta y por día, y ocupación de cada salida; se descargan en CSV.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/portal/organizations/${organization.id}/reports`}>Ver reportes</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {runsRoutes(organization.type) && permissions.includes('finance.view') ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>Cobros</CardTitle>
                <CardDescription>
                  Quién recibe los pagos de tus pasajeros; si los recibe tu empresa, tus cuentas,
                  los pagos por verificar y los reembolsos.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/portal/organizations/${organization.id}/payments`}>Ver cobros</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {runsRoutes(organization.type) && permissions.includes('finance.view') ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>Liquidaciones</CardTitle>
                <CardDescription>
                  Lo que la plataforma le debe a la empresa por los boletos vendidos, y los pagos
                  recibidos.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/portal/organizations/${organization.id}/settlement`}>Ver saldo</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {runsRoutes(organization.type) && permissions.includes('operations.dispatch') ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1">
                <CardTitle>Despacho</CardTitle>
                <CardDescription>Vehículo y conductor de cada salida del día.</CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={`/portal/organizations/${organization.id}/dispatch`}>
                  Abrir despacho
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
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
    <Card>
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
            oficial del BCV; USDT se cobra 1:1 con el dólar. Sin tasa en reales, PIX no se ofrece.
            El monto se fija cuando el pasajero elige cómo pagar.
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
    <Card>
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
