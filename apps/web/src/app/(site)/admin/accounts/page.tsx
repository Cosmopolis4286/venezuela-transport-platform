import {
  GUEST_BURST_HOURS,
  GUEST_BURST_THRESHOLD,
  ACCOUNT_LIST_PAGE_SIZE,
  PLATFORM_ROLES,
  type AdminAccount,
  type AdminAccountPage,
  type GuestBurst,
  PLATFORM_ROLE_LABELS,
  platformRoleHasPermission,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { formatDate, formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { AccountCard } from './account-card';

export const metadata: Metadata = { title: 'Usuarios' };

export default function AccountsPage({ searchParams }: PageProps<'/admin/accounts'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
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
  const seesStaff = platformRoleHasPermission(viewer.platformRole, 'staff.manage');
  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const role = typeof query.role === 'string' ? query.role : '';
  const status = typeof query.status === 'string' ? query.status : '';
  const page = Math.max(1, Number(typeof query.page === 'string' ? query.page : 1) || 1);
  const listParams = new URLSearchParams({ page: String(page) });
  if (q) listParams.set('q', q);
  if (role) listParams.set('role', role);
  if (status) listParams.set('status', status);
  const canWrite = platformRoleHasPermission(viewer.platformRole, 'staff.manage');
  const [found, blocked, bursts, listing, staff] = await Promise.all([
    q.length >= 3
      ? apiFetch<AdminAccount[]>(`/admin/accounts?q=${encodeURIComponent(q)}`)
      : Promise.resolve([] as AdminAccount[]),
    apiFetch<AdminAccount[]>('/admin/accounts/blocked'),
    apiFetch<GuestBurst[]>('/admin/accounts/bursts'),
    apiFetch<AdminAccountPage>(`/admin/accounts/list?${listParams}`),
    seesStaff ? apiFetch<AdminAccount[]>('/admin/accounts/staff') : Promise.resolve([]),
  ]);

  const pageHref = (n: number) =>
    `/admin/accounts?${new URLSearchParams({ ...(q ? { q } : {}), ...(role ? { role } : {}), ...(status ? { status } : {}), page: String(n) })}`;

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
            {staff.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nadie tiene rol todavía.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {staff.map((person) => (
                  <li key={person.userId} className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/accounts/${person.userId}`}
                      className="font-medium hover:underline"
                    >
                      {person.name ?? person.email ?? person.userId}
                    </Link>
                    <Badge variant="secondary">
                      {person.platformRole ? PLATFORM_ROLE_LABELS[person.platformRole] : '—'}
                    </Badge>
                    <span className="text-muted-foreground">{person.email ?? person.phone}</span>
                  </li>
                ))}
              </ul>
            )}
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
          <form className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Correo, teléfono o nombre
              <Input name="q" maxLength={80} defaultValue={q} placeholder="+58 412 1234567" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Rol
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
              Estado
              <Select name="status" defaultValue={status}>
                <option value="">Todos</option>
                <option value="active">Activas</option>
                <option value="suspended">Bloqueadas</option>
                <option value="deleted">Borradas</option>
              </Select>
            </label>
            <Button type="submit" variant="outline">
              Filtrar
            </Button>
          </form>
          <CardDescription>
            {listing.total} cuentas con registro (sin invitados). Para un invitado, busca por el
            teléfono que escribió en un viaje, por su WhatsApp o por su id.
          </CardDescription>
          <ul className="flex flex-col gap-2 text-sm">
            {listing.items.map((account) => (
              <li key={account.userId} className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/admin/accounts/${account.userId}`}
                  className="font-medium hover:underline"
                >
                  {account.name ?? account.email ?? account.userId}
                </Link>
                <span className="text-muted-foreground">
                  {[account.email, account.phone].filter(Boolean).join(' · ')} ·{' '}
                  {formatDate(account.createdAt)}
                </span>
                {account.platformRole ? (
                  <Badge variant="secondary">{PLATFORM_ROLE_LABELS[account.platformRole]}</Badge>
                ) : null}
                {account.status === 'suspended' ? (
                  <Badge variant="destructive">Bloqueada</Badge>
                ) : null}
                {account.status === 'deleted' ? <Badge variant="secondary">Borrada</Badge> : null}
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-3 text-sm">
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className="hover:underline">
                ← Anterior
              </Link>
            ) : null}
            <span className="text-muted-foreground">
              Página {listing.page} de{' '}
              {Math.max(1, Math.ceil(listing.total / ACCOUNT_LIST_PAGE_SIZE))}
            </span>
            {listing.page * ACCOUNT_LIST_PAGE_SIZE < listing.total ? (
              <Link href={pageHref(page + 1)} className="hover:underline">
                Siguiente →
              </Link>
            ) : null}
          </div>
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
