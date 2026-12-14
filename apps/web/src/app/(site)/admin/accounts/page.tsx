import {
  BLOCK_REASON_MAX,
  BLOCK_REASON_MIN,
  GUEST_BURST_HOURS,
  GUEST_BURST_THRESHOLD,
  type AdminAccount,
  type GuestBurst,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDate, formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { blockAccount, unblockAccount } from './actions';

export const metadata: Metadata = { title: 'Cuentas' };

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
  await requirePlatformPermission('accounts.block');
  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const [found, blocked, bursts] = await Promise.all([
    q.length >= 3
      ? apiFetch<AdminAccount[]>(`/admin/accounts?q=${encodeURIComponent(q)}`)
      : Promise.resolve([] as AdminAccount[]),
    apiFetch<AdminAccount[]>('/admin/accounts/blocked'),
    apiFetch<GuestBurst[]>('/admin/accounts/bursts'),
  ]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Cuentas</PageTitle>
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

function AccountCard({ account }: { account: AdminAccount }) {
  const blocked = account.status === 'suspended';
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{account.name ?? 'Sin nombre'}</CardTitle>
          {account.guest ? <Badge variant="secondary">Sin cuenta (invitado)</Badge> : null}
          {account.staff ? <Badge variant="secondary">Personal</Badge> : null}
          {blocked ? <Badge variant="destructive">Bloqueada</Badge> : null}
          {account.status === 'deleted' ? <Badge variant="secondary">Borrada</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {[account.email, account.phone].filter(Boolean).join(' · ') || 'Sin correo ni teléfono'} ·
          creada el {formatDate(account.createdAt)} · {account.rides.total} pedidos de taxi o moto (
          {account.rides.unanswered} sin respuesta)
        </p>
        {blocked ? (
          <>
            <p className="text-sm">
              Bloqueada el {account.blockedAt ? formatDate(account.blockedAt) : '—'}:{' '}
              {account.blockedReason}
            </p>
            <ActionForm action={unblockAccount} hidden={{ userId: account.userId }}>
              <SubmitButton>Desbloquear</SubmitButton>
            </ActionForm>
          </>
        ) : account.staff || account.status === 'deleted' ? null : (
          <ActionForm action={blockAccount} hidden={{ userId: account.userId }}>
            <label className="flex flex-col gap-1 text-sm">
              Motivo (queda en la auditoría)
              <Input
                name="reason"
                minLength={BLOCK_REASON_MIN}
                maxLength={BLOCK_REASON_MAX}
                required
              />
            </label>
            <SubmitButton>Bloquear cuenta</SubmitButton>
          </ActionForm>
        )}
      </CardContent>
    </Card>
  );
}
