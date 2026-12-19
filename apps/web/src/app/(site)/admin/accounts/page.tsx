import {
  GUEST_BURST_HOURS,
  GUEST_BURST_THRESHOLD,
  type AdminAccount,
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
import { Input } from '@/components/ui/input';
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
  const [found, blocked, bursts, recent, staff] = await Promise.all([
    q.length >= 3
      ? apiFetch<AdminAccount[]>(`/admin/accounts?q=${encodeURIComponent(q)}`)
      : Promise.resolve([] as AdminAccount[]),
    apiFetch<AdminAccount[]>('/admin/accounts/blocked'),
    apiFetch<GuestBurst[]>('/admin/accounts/bursts'),
    apiFetch<AdminAccount[]>('/admin/accounts/recent'),
    seesStaff ? apiFetch<AdminAccount[]>('/admin/accounts/staff') : Promise.resolve([]),
  ]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Usuarios</PageTitle>
        <p className="text-sm text-muted-foreground">
          Para apartar a quien abusa del servicio (pedidos falsos, insultos). Busca por correo,
          teléfono, nombre o id: un pasajero sin cuenta se encuentra por el teléfono que escribió en
          un viaje o por su número de WhatsApp. Al bloquear se cierran sus sesiones y avisos, se
          retiran sus pedidos que nadie tomó y no puede volver a pedir ni reservar. Queda en la
          auditoría con tu nombre y el motivo.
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
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <form className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Correo, teléfono, nombre o id
              <Input
                name="q"
                maxLength={80}
                defaultValue={q}
                placeholder="+58 412 1234567"
                minLength={3}
                required
              />
            </label>
            <Button type="submit" variant="outline">
              Buscar
            </Button>
          </form>
          {q.length >= 3 && found.length === 0 ? (
            <CardDescription>No encontramos ninguna cuenta con «{q}».</CardDescription>
          ) : null}
        </CardContent>
      </Card>
      {found.map((account) => (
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
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>Registrados recientemente</CardTitle>
          <CardDescription>
            Las últimas 30 cuentas con registro (sin invitados). Para otras, usa la búsqueda.
          </CardDescription>
          <ul className="flex flex-col gap-2 text-sm">
            {recent.map((account) => (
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
              </li>
            ))}
          </ul>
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
