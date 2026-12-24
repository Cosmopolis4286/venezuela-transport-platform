import {
  ABUSE_SIGNAL_LABELS,
  GUEST_BURST_HOURS,
  GUEST_BURST_THRESHOLD,
  ACCOUNT_LIST_PAGE_SIZE,
  ORGANIZATION_ROLES,
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_TYPE_LABELS,
  PLATFORM_ROLES,
  type AccountOrganizationOption,
  type AccountAbuseSignal,
  type AdminAccount,
  type AdminAccountListItem,
  type OrganizationRole,
  type PlatformRole,
  type AdminAccountPage,
  type GuestBurst,
  PLATFORM_ROLE_LABELS,
  userHasPermission,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { ActiveFilters, DataTable, Pagination, type Column } from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/input';
import { filterHref } from '@/lib/filters';
import { formatDate, formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { AccountCard } from './account-card';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Usuarios' };

const BASE = '/admin/accounts';
const STATUS_LABELS: Record<string, string> = {
  active: 'Activas',
  suspended: 'Bloqueadas',
  deleted: 'Borradas',
};
/** Quick views: each one is a set of filters (an unset key is cleared). */
const SEGMENTS: { label: string; filters: Record<string, string> }[] = [
  { label: 'Todas', filters: {} },
  { label: 'Personal de la plataforma', filters: { role: 'any' } },
  { label: 'Equipos de empresas y líneas', filters: { orgRole: 'any' } },
  { label: 'Usuarios normales', filters: { role: 'none', orgRole: '' } },
  { label: 'Bloqueadas', filters: { status: 'suspended' } },
];

export default function AccountsPage({ searchParams }: PageProps<'/admin/accounts'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Accounts searchParams={searchParams} />
    </Suspense>
  );
}

async function Accounts({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requirePlatformPermission('accounts.block');
  const seesStaff = userHasPermission(viewer, 'staff.manage');
  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const role = typeof query.role === 'string' ? query.role : '';
  const status = typeof query.status === 'string' ? query.status : '';
  const orgRole = typeof query.orgRole === 'string' ? query.orgRole : '';
  const organizationId = typeof query.organizationId === 'string' ? query.organizationId : '';
  const page = Math.max(1, Number(typeof query.page === 'string' ? query.page : 1) || 1);
  const listParams = new URLSearchParams({ page: String(page) });
  if (q) listParams.set('q', q);
  if (role) listParams.set('role', role);
  if (status) listParams.set('status', status);
  if (orgRole) listParams.set('orgRole', orgRole);
  if (organizationId) listParams.set('organizationId', organizationId);
  const canWrite = userHasPermission(viewer, 'staff.manage');
  const [found, blocked, bursts, abuse, listing, staff, organizationOptions] = await Promise.all([
    q.length >= 3
      ? apiFetch<AdminAccount[]>(`/admin/accounts?q=${encodeURIComponent(q)}`)
      : Promise.resolve([] as AdminAccount[]),
    apiFetch<AdminAccount[]>('/admin/accounts/blocked'),
    apiFetch<GuestBurst[]>('/admin/accounts/bursts'),
    apiFetch<AccountAbuseSignal[]>('/admin/accounts/abuse'),
    apiFetch<AdminAccountPage>(`/admin/accounts/list?${listParams}`),
    seesStaff ? apiFetch<AdminAccount[]>('/admin/accounts/staff') : Promise.resolve([]),
    apiFetch<AccountOrganizationOption[]>('/admin/accounts/organizations'),
  ]);

  const current: Record<string, string | undefined> = {
    q: q || undefined,
    role: role || undefined,
    orgRole: orgRole || undefined,
    organizationId: organizationId || undefined,
    status: status || undefined,
  };
  const without = (key: string) => filterHref(BASE, current, { [key]: undefined, page: undefined });
  const activeFilters = [
    q ? { label: 'Búsqueda', value: q, removeHref: without('q') } : null,
    role
      ? {
          label: 'Rol en la plataforma',
          value:
            role === 'none'
              ? 'Usuarios normales'
              : role === 'any'
                ? 'Todo el personal'
                : (PLATFORM_ROLE_LABELS[role as PlatformRole] ?? role),
          removeHref: without('role'),
        }
      : null,
    orgRole
      ? {
          label: 'Rol en una empresa',
          value:
            orgRole === 'any'
              ? 'Con algún rol de empresa'
              : (ORGANIZATION_ROLE_LABELS[orgRole as OrganizationRole] ?? orgRole),
          removeHref: without('orgRole'),
        }
      : null,
    organizationId
      ? {
          label: 'Empresa o línea',
          value: organizationOptions.find((o) => o.id === organizationId)?.name ?? organizationId,
          removeHref: without('organizationId'),
        }
      : null,
    status
      ? {
          label: 'Estado',
          value: STATUS_LABELS[status] ?? status,
          removeHref: without('status'),
        }
      : null,
  ].filter((f) => f !== null);
  const columns: Column<AdminAccountListItem>[] = [
    {
      key: 'name',
      header: 'Usuario',
      primary: true,
      cell: (account) => (
        <Link href={`/admin/accounts/${account.userId}`} className="hover:underline">
          {account.name ?? account.email ?? account.userId}
        </Link>
      ),
    },
    {
      key: 'contact',
      header: 'Contacto',
      hideBelow: 'sm',
      cell: (account) => (
        <span className="flex flex-col text-muted-foreground">
          {account.email ? <span className="break-all">{account.email}</span> : null}
          {account.phone ? <span>{account.phone}</span> : null}
          {!account.email && !account.phone ? '—' : null}
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Plataforma',
      hideBelow: 'md',
      cell: (account) =>
        account.platformRole ? (
          <Badge variant="secondary">{PLATFORM_ROLE_LABELS[account.platformRole]}</Badge>
        ) : (
          <span className="text-muted-foreground">Usuario</span>
        ),
    },
    {
      key: 'orgs',
      header: 'Empresas y líneas',
      hideBelow: 'lg',
      cell: (account) =>
        account.memberships.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {account.memberships.slice(0, 3).map((m) => (
              <li key={m.organization.id}>
                <Link
                  href={filterHref(BASE, current, {
                    organizationId: m.organization.id,
                    page: undefined,
                  })}
                  className="hover:underline"
                >
                  {m.organization.name}
                </Link>{' '}
                <span className="text-muted-foreground">· {ORGANIZATION_ROLE_LABELS[m.role]}</span>
              </li>
            ))}
            {account.memberships.length > 3 ? (
              <li className="text-muted-foreground">+{account.memberships.length - 3} más</li>
            ) : null}
          </ul>
        ),
    },
    {
      key: 'status',
      header: 'Estado',
      cell: (account) =>
        account.status === 'suspended' ? (
          <Badge variant="destructive">Bloqueada</Badge>
        ) : account.status === 'deleted' ? (
          <Badge variant="secondary">Borrada</Badge>
        ) : (
          <Badge variant="success">Activa</Badge>
        ),
    },
    {
      key: 'created',
      header: 'Creada',
      hideBelow: 'md',
      cell: (account) => (
        <span className="text-muted-foreground">{formatDate(account.createdAt)}</span>
      ),
    },
  ];

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Usuarios</PageTitle>
        <p className="text-sm text-muted-foreground">
          Crea, edita, bloquea y borra cuentas. Al bloquear a quien abusa del servicio (pedidos
          falsos, insultos) se cierran sus sesiones y avisos, se retiran sus pedidos que nadie tomó
          y no puede volver a pedir ni reservar. Queda en la auditoría con tu nombre y el motivo.
        </p>
      </div>
      {abuse.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardTitle>Cuentas con señales de abuso</CardTitle>
            <CardDescription>
              Apartan puestos y los dejan vencer, reservan en efectivo sin abordar o tienen pagos
              rechazados. Son solo avisos para mirar la cuenta: la plataforma ya les limita apartar
              más puestos, pero no bloquea a nadie sola. Abre la cuenta para ver el detalle y, si
              hace falta, bloquearla con un motivo.
            </CardDescription>
            <ul className="flex flex-col gap-2 text-sm">
              {abuse.map((signal) => (
                <li key={`${signal.userId}-${signal.kind}`} className="flex flex-wrap gap-x-2">
                  <Link
                    href={`${BASE}/${signal.userId}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {signal.name ?? (signal.guest ? 'Invitado' : 'Sin nombre')}
                  </Link>
                  {signal.guest ? <Badge variant="outline">Invitado</Badge> : null}
                  {signal.blocked ? <Badge variant="destructive">Bloqueada</Badge> : null}
                  <span className="text-muted-foreground">
                    {ABUSE_SIGNAL_LABELS[signal.kind]}: {signal.count} · último{' '}
                    {formatDateTime(signal.lastAt)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {bursts.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardTitle>Muchos invitados desde una misma red</CardTitle>
            <CardDescription>
              {GUEST_BURST_THRESHOLD} invitados nuevos o más en {GUEST_BURST_HOURS} horas desde la
              misma dirección. Es solo un aviso: muchos teléfonos comparten una dirección (datos
              móviles, wifi de un terminal), así que no se bloquea a nadie. Si ves pedidos falsos,
              busca abajo uno de los ids y bloquea esa cuenta.
            </CardDescription>
            {bursts.map((burst) => (
              <div key={burst.ip} className="flex flex-col gap-1 text-sm">
                <p>
                  <span className="font-medium">{burst.ip}</span>: {burst.guests} invitados, del{' '}
                  {formatDateTime(burst.firstAt)} al {formatDateTime(burst.lastAt)}
                </p>
                <p className="break-all text-muted-foreground">
                  Últimos: {burst.recentGuestIds.join(' · ')}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
      {found
        .filter((account) => account.guest)
        .map((account) => (
          <AccountCard key={account.userId} account={account} />
        ))}
      {seesStaff ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Personal de la plataforma</CardTitle>
            <CardDescription>
              Quién tiene acceso a la administración y con qué rol. Abre una cuenta para cambiar su
              rol.
            </CardDescription>
            <DataTable
              caption="Personal de la plataforma"
              rows={staff}
              rowKey={(person) => person.userId}
              empty="Nadie tiene rol todavía."
              columns={[
                {
                  key: 'name',
                  header: 'Persona',
                  primary: true,
                  cell: (person) => (
                    <Link href={`/admin/accounts/${person.userId}`} className="hover:underline">
                      {person.name ?? person.email ?? person.userId}
                    </Link>
                  ),
                },
                {
                  key: 'role',
                  header: 'Rol',
                  cell: (person) => (
                    <Badge variant="secondary">
                      {person.platformRole ? PLATFORM_ROLE_LABELS[person.platformRole] : '—'}
                    </Badge>
                  ),
                },
                {
                  key: 'contact',
                  header: 'Contacto',
                  hideBelow: 'sm',
                  cell: (person) => (
                    <span className="text-muted-foreground">{person.email ?? person.phone}</span>
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Todas las cuentas</CardTitle>
            {canWrite ? (
              <Button asChild>
                <Link href="/admin/accounts/new">Nuevo usuario</Link>
              </Button>
            ) : null}
          </div>
          <nav aria-label="Vistas rápidas" className="flex flex-wrap gap-2">
            {SEGMENTS.map((segment) => {
              const on = ['role', 'orgRole', 'organizationId', 'status'].every(
                (key) => (current[key] ?? '') === (segment.filters[key] ?? ''),
              );
              return (
                <Link
                  key={segment.label}
                  href={filterHref(BASE, { q: q || undefined }, segment.filters)}
                  aria-current={on ? 'page' : undefined}
                  className={`rounded-full border px-3 py-1 text-sm ${
                    on ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
                  }`}
                >
                  {segment.label}
                </Link>
              );
            })}
          </nav>
          <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <label className="flex flex-col gap-1 text-sm lg:col-span-2">
              Correo, teléfono o nombre
              <Input name="q" maxLength={80} defaultValue={q} placeholder="+58 412 1234567" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Rol en la plataforma
              <Select name="role" defaultValue={role}>
                <option value="">Todos</option>
                <option value="none">Usuarios normales</option>
                <option value="any">Todo el personal</option>
                {PLATFORM_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {PLATFORM_ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Rol en una empresa
              <Select name="orgRole" defaultValue={orgRole}>
                <option value="">Cualquiera</option>
                <option value="any">Con algún rol de empresa</option>
                {ORGANIZATION_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ORGANIZATION_ROLE_LABELS[r]}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Empresa o línea
              <Select name="organizationId" defaultValue={organizationId}>
                <option value="">Todas</option>
                {organizationOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} · {ORGANIZATION_TYPE_LABELS[o.type]}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Estado
              <Select name="status" defaultValue={status}>
                <option value="">Todos</option>
                <option value="active">Activas</option>
                <option value="suspended">Bloqueadas</option>
                <option value="deleted">Borradas</option>
              </Select>
            </label>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-6">
              <Button type="submit" variant="outline">
                Filtrar
              </Button>
            </div>
          </form>
          <ActiveFilters filters={activeFilters} clearHref={BASE} />
          <CardDescription>
            Cuentas con registro (sin invitados). Para un invitado, busca por el teléfono que
            escribió en un viaje, por su WhatsApp o por su id.
          </CardDescription>
          <DataTable
            caption="Cuentas de usuario"
            rows={listing.items}
            rowKey={(account) => account.userId}
            empty="Ninguna cuenta coincide con los filtros."
            columns={columns}
          />
          <Pagination
            page={listing.page}
            pageSize={ACCOUNT_LIST_PAGE_SIZE}
            total={listing.total}
            href={(n) => filterHref(BASE, current, { page: String(n) })}
          />
        </CardContent>
      </Card>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">Bloqueadas</h2>
        {blocked.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay cuentas bloqueadas.</p>
        ) : null}
      </div>
      {blocked.map((account) => (
        <AccountCard key={account.userId} account={account} />
      ))}
    </>
  );
}
