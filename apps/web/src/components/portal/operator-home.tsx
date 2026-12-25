import {
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_TYPE_LABELS,
  longDate,
  networkClock,
  todayInVenezuela,
  type OrganizationMembershipSummary,
  type OrganizationStatus,
  type OrganizationType,
  type ReceivedInvitation,
  type TripSummary,
  type UserProfile,
} from '@vtp/shared-types';
import {
  ArrowRight,
  Bike,
  Building2,
  Palmtree,
  Bus,
  CarTaxiFront,
  ClipboardList,
  Banknote,
  MailPlus,
  Plus,
  Search,
  ShieldAlert,
  Ticket,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ORGANIZATION_STATUS_LABELS, formatDate, statusVariant } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { cn } from '@/lib/utils';
import { respondToInvitation } from '@/app/(site)/portal/actions';

const currentTime = () => Date.now();

const TYPE_ICON: Record<OrganizationType, LucideIcon> = {
  bus_company: Bus,
  taxi_line: CarTaxiFront,
  moto_line: Bike,
  terminal: Building2,
  tourism_operator: Palmtree,
};

/** What to tell the owner while the organization cannot sell yet. */
const STATUS_NOTE: Partial<Record<OrganizationStatus, string>> = {
  pending_review: 'Está en revisión: la administración la aprobará pronto y te avisamos.',
  suspended: 'Está suspendida: no puede vender hasta que la administración la reactive.',
  rejected: 'Fue rechazada. Revisa tus datos o escribe a soporte.',
};

interface Snapshot {
  trips: TripSummary[] | null;
}

const pending = (t: TripSummary) => !t.cancellation && !t.departedAt;

/**
 * The operator's landing page: every organization they belong to with today's figures, what needs
 * attention (invitations, organizations that cannot sell, departures without a vehicle or driver)
 * and quick links by what their role may do. Each figure only appears when the role can see it.
 */
export async function OperatorHome({ user, query }: { user: UserProfile; query: string }) {
  const [memberships, invitations] = await Promise.all([
    apiFetch<OrganizationMembershipSummary[]>('/me/organizations'),
    apiFetch<ReceivedInvitation[]>('/me/invitations'),
  ]);
  const today = todayInVenezuela();
  const nowClock = networkClock(currentTime());

  // One light call per active organization the person may see trips of.
  const snapshots = new Map<string, Snapshot>(
    await Promise.all(
      memberships.map(async ({ organization, permissions }): Promise<[string, Snapshot]> => {
        const can = organization.status === 'active' && permissions.includes('bookings.view');
        const trips = can
          ? await apiFetch<TripSummary[]>(
              `/organizations/${encodeURIComponent(organization.id)}/trips?date=${today}`,
            ).catch(() => null)
          : null;
        return [organization.id, { trips }];
      }),
    ),
  );

  const all = [...snapshots.values()].flatMap((s) => s.trips ?? []);
  const upcomingAll = all.filter(pending);
  const soldToday = all.reduce((sum, t) => sum + t.soldSeats, 0);
  const unassignedAll = upcomingAll.filter((t) => !t.vehicle || !t.driver);
  const active = memberships.filter((m) => m.organization.status === 'active');
  const blocked = memberships.filter((m) => m.organization.status !== 'active');

  const q = query.trim().toLowerCase();
  const shown = memberships.filter(({ organization }) =>
    q
      ? [organization.tradeName ?? '', organization.legalName, organization.rif]
          .join(' ')
          .toLowerCase()
          .includes(q)
      : true,
  );

  const attention = [
    ...invitations.map((invitation) => ({ kind: 'invitation' as const, invitation })),
    ...blocked.map((m) => ({ kind: 'blocked' as const, membership: m })),
    ...memberships.flatMap((m) => {
      const trips = snapshots.get(m.organization.id)?.trips ?? [];
      const missing = trips.filter(pending).filter((t) => !t.vehicle || !t.driver);
      return missing.length && m.permissions.includes('operations.dispatch')
        ? [{ kind: 'dispatch' as const, membership: m, count: missing.length }]
        : [];
    }),
  ];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <PageTitle>Mis organizaciones</PageTitle>
          <p className="text-sm text-muted-foreground">
            {user.firstName ? `Hola, ${user.firstName}. ` : ''}
            {longDate(today, 'es')}
          </p>
        </div>
        <Button asChild>
          <Link href="/portal/organizations/new">
            <Plus className="h-4 w-4" aria-hidden />
            Registrar organización
          </Link>
        </Button>
      </div>

      {memberships.length > 0 ? (
        <PortalStats>
          <PortalStat
            icon={Building2}
            tint="blue"
            label="Organizaciones"
            value={memberships.length}
            note={
              active.length === memberships.length ? 'todas activas' : `${active.length} activas`
            }
          />
          <PortalStat
            icon={Bus}
            tint="teal"
            label="Salidas por hacer"
            value={upcomingAll.length}
            note="hoy, en todas"
          />
          <PortalStat
            icon={Ticket}
            tint="green"
            label="Puestos vendidos"
            value={soldToday}
            note="hoy"
          />
          <PortalStat
            icon={TriangleAlert}
            tint="amber"
            label="Sin vehículo o conductor"
            value={unassignedAll.length}
            tone={unassignedAll.length ? 'warning' : 'default'}
            note="salidas de hoy"
          />
        </PortalStats>
      ) : null}

      {attention.length > 0 ? (
        <Card className="border-warning/60">
          <CardContent className="flex flex-col gap-3 p-5">
            <CardTitle className="flex items-center gap-2 text-base">
              <TriangleAlert className="h-4 w-4 text-warning" aria-hidden />
              Requiere tu atención
            </CardTitle>
            <ul className="flex flex-col divide-y">
              {attention.map((item) => {
                if (item.kind === 'invitation') {
                  const { invitation } = item;
                  return (
                    <li
                      key={`i-${invitation.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-start gap-3">
                        <MailPlus className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                        <div>
                          <p className="text-sm font-medium">
                            Te invitaron a{' '}
                            {invitation.organization.tradeName ?? invitation.organization.legalName}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Como {ORGANIZATION_ROLE_LABELS[invitation.role]} · vence{' '}
                            {formatDate(invitation.expiresAt)}
                          </p>
                        </div>
                      </div>
                      <ActionForm
                        action={respondToInvitation}
                        hidden={{ invitationId: invitation.id }}
                        className="flex-row"
                      >
                        <div className="flex gap-2">
                          <SubmitButton name="decision" value="accept" size="sm">
                            Aceptar
                          </SubmitButton>
                          <SubmitButton
                            confirm="Rechazas la invitación a esta empresa. Tendrán que invitarte de nuevo."
                            confirmTitle="¿Rechazar la invitación?"
                            confirmLabel="Sí, rechazar"
                            name="decision"
                            value="decline"
                            size="sm"
                            variant="outline"
                          >
                            Rechazar
                          </SubmitButton>
                        </div>
                      </ActionForm>
                    </li>
                  );
                }
                const { organization } = item.membership;
                const name = organization.tradeName ?? organization.legalName;
                const href = `/portal/organizations/${organization.id}`;
                return (
                  <li
                    key={`${item.kind}-${organization.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex items-start gap-3">
                      {item.kind === 'blocked' ? (
                        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
                      ) : (
                        <ClipboardList
                          className="mt-0.5 h-5 w-5 shrink-0 text-warning"
                          aria-hidden
                        />
                      )}
                      <p className="text-sm">
                        <span className="font-medium">{name}</span>
                        {item.kind === 'blocked'
                          ? ` · ${STATUS_NOTE[organization.status] ?? ''}`
                          : ` · ${item.count} ${item.count === 1 ? 'salida de hoy sin' : 'salidas de hoy sin'} vehículo o conductor`}
                      </p>
                    </div>
                    {item.kind === 'dispatch' ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`${href}/dispatch`}>Despachar</Link>
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {memberships.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary">
              <Building2 className="h-7 w-7" aria-hidden />
            </span>
            <p className="text-lg font-semibold">Aún no perteneces a ninguna organización</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Registra tu empresa de autobuses, línea de taxis o terminal. Quedará en revisión hasta
              que la administración la apruebe; si alguien te invita, la invitación aparece arriba.
            </p>
            <Button asChild>
              <Link href="/portal/organizations/new">Registrar organización</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {memberships.length >= 4 ? (
            <form action="/portal" className="flex items-center gap-2">
              <Input
                name="q"
                defaultValue={query}
                placeholder="Buscar por nombre o RIF"
                aria-label="Buscar mis organizaciones"
                className="max-w-xs"
              />
              <Button type="submit" variant="outline" size="icon" aria-label="Buscar">
                <Search className="h-4 w-4" />
              </Button>
            </form>
          ) : null}
          {shown.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-sm text-muted-foreground">
                Ninguna organización coincide con tu búsqueda.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {shown.map((membership) => (
                <OrganizationCard
                  key={membership.organization.id}
                  membership={membership}
                  trips={snapshots.get(membership.organization.id)?.trips ?? null}
                  nowClock={nowClock}
                />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

function OrganizationCard({
  membership,
  trips,
  nowClock,
}: {
  membership: OrganizationMembershipSummary;
  trips: TripSummary[] | null;
  nowClock: string;
}) {
  const { organization, role, permissions } = membership;
  const can = (p: string) => (permissions as string[]).includes(p);
  const href = `/portal/organizations/${organization.id}`;
  const Icon = TYPE_ICON[organization.type];
  const name = organization.tradeName ?? organization.legalName;
  const active = organization.status === 'active';
  const upcoming = (trips ?? [])
    .filter(pending)
    .sort((a, b) => a.departureTime.localeCompare(b.departureTime));
  const next = upcoming.find((t) => t.departureTime.slice(0, 5) >= nowClock) ?? upcoming[0];
  const capacity = (trips ?? []).reduce((sum, t) => sum + t.capacity, 0);
  const sold = (trips ?? []).reduce((sum, t) => sum + t.soldSeats, 0);
  const fill = capacity ? Math.round((sold / capacity) * 100) : 0;
  const links = [
    ...(can('bookings.view') ? [{ href: `${href}/trips`, label: 'Viajes', icon: Bus }] : []),
    ...(can('operations.dispatch')
      ? [{ href: `${href}/dispatch`, label: 'Despacho', icon: ClipboardList }]
      : []),
    ...(can('reports.view') ? [{ href: `${href}/reports`, label: 'Ventas', icon: Banknote }] : []),
  ];
  return (
    <Card
      className={cn(
        'group relative overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-md',
        !active && 'opacity-90',
      )}
    >
      <CardContent className="flex h-full flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              'grid h-12 w-12 shrink-0 place-items-center rounded-xl',
              active ? 'bg-navy text-white' : 'bg-muted text-muted-foreground',
            )}
          >
            <Icon className="h-6 w-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold">
              {/* The whole card is the link; the quick links below sit above it. */}
              <Link href={href} prefetch className="after:absolute after:inset-0">
                {name}
              </Link>
            </h2>
            <p className="text-xs text-muted-foreground">
              {ORGANIZATION_TYPE_LABELS[organization.type]} · RIF {organization.rif}
            </p>
          </div>
          <Badge variant={statusVariant(organization.status)}>
            {ORGANIZATION_STATUS_LABELS[organization.status]}
          </Badge>
        </div>

        {active && trips !== null ? (
          <div className="flex flex-col gap-2 rounded-xl bg-muted/50 p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">
                {upcoming.length === 0
                  ? 'Sin salidas por hacer hoy'
                  : `${upcoming.length} ${upcoming.length === 1 ? 'salida' : 'salidas'} por hacer hoy`}
              </span>
              <span className="text-xs text-muted-foreground">
                {sold} de {capacity} puestos
              </span>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-background"
              role="progressbar"
              aria-label="Ocupación de hoy"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={fill}
            >
              <div className="h-full rounded-full bg-teal" style={{ width: `${fill}%` }} />
            </div>
            {next ? (
              <p className="text-xs text-muted-foreground">
                Próxima:{' '}
                <span className="font-medium text-foreground">
                  {next.departureTime.slice(0, 5)}
                </span>{' '}
                · {next.route.name}
              </p>
            ) : null}
          </div>
        ) : !active ? (
          <p className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
            {STATUS_NOTE[organization.status]}
          </p>
        ) : null}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Tu rol:{' '}
            <span className="font-medium text-foreground">{ORGANIZATION_ROLE_LABELS[role]}</span>
          </p>
          <div className="relative z-10 flex flex-wrap items-center gap-1">
            {active
              ? links.map(({ href: to, label, icon: LinkIcon }) => (
                  <Button key={to} asChild size="sm" variant="ghost" className="h-8 gap-1.5 px-2.5">
                    <Link href={to}>
                      <LinkIcon className="h-3.5 w-3.5" aria-hidden />
                      {label}
                    </Link>
                  </Button>
                ))
              : null}
            <span className="ml-1 flex items-center gap-1 text-sm font-medium text-primary">
              Abrir
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
