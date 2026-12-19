import {
  ORGANIZATION_ROLE_LABELS,
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLES,
  platformRoleHasPermission,
  type AdminAccountDetail,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { setPlatformRole } from '../actions';
import { AccountCard } from '../account-card';

export const metadata: Metadata = { title: 'Usuario' };

export default function UserPage({ params }: PageProps<'/admin/accounts/[userId]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
      <User params={params} />
    </Suspense>
  );
}

async function User({ params }: { params: Promise<{ userId: string }> }) {
  const viewer = await requirePlatformPermission('accounts.block');
  const { userId } = await params;
  const account = await apiFetch<AdminAccountDetail>(
    `/admin/accounts/${encodeURIComponent(userId)}`,
  );
  const canGiveRoles = platformRoleHasPermission(viewer.platformRole, 'staff.manage');
  const assignable =
    account.userId !== viewer.id &&
    !account.guest &&
    !account.codeOnly &&
    account.status === 'active';

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/accounts" className="text-sm text-muted-foreground hover:underline">
          ← Usuarios
        </Link>
        <PageTitle>{account.name ?? 'Sin nombre'}</PageTitle>
        <p className="text-xs break-all text-muted-foreground">{account.userId}</p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>Cuenta</CardTitle>
          <div className="flex flex-wrap gap-2">
            {account.platformRole ? (
              <Badge variant="secondary">
                Plataforma: {PLATFORM_ROLE_LABELS[account.platformRole]}
              </Badge>
            ) : null}
            {account.guest ? <Badge variant="secondary">Invitado</Badge> : null}
            {account.codeOnly ? (
              <Badge variant="secondary">Entra con código de empresa</Badge>
            ) : null}
            {account.identityVerified ? (
              <Badge variant="success">Identidad verificada</Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {[account.email, account.phone].filter(Boolean).join(' · ') || 'Sin correo ni teléfono'}{' '}
            · creada el {formatDate(account.createdAt)} · {account.bookings} reservas ·{' '}
            {account.rides.total} pedidos de taxi o moto
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>Empresas</CardTitle>
          {account.memberships.length === 0 ? (
            <CardDescription>No pertenece a ninguna empresa.</CardDescription>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {account.memberships.map((m) => (
                <li key={m.organization.id} className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/portal/organizations/${m.organization.id}`}
                    className="font-medium hover:underline"
                  >
                    {m.organization.name}
                  </Link>
                  <Badge variant="outline">{ORGANIZATION_ROLE_LABELS[m.role]}</Badge>
                </li>
              ))}
            </ul>
          )}
          <CardDescription>
            El rol dentro de una empresa lo cambia su dueño o administrador en el equipo de la
            empresa.
          </CardDescription>
        </CardContent>
      </Card>

      {canGiveRoles ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Rol en la plataforma</CardTitle>
            <CardDescription>
              Da acceso a la administración. Rige desde ya y queda en la auditoría. No puedes
              cambiar el tuyo ni el de un invitado o una cuenta bloqueada.
            </CardDescription>
            {assignable ? (
              <ActionForm action={setPlatformRole} hidden={{ userId: account.userId }}>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm">
                    Rol
                    <Select name="role" defaultValue={account.platformRole ?? ''}>
                      <option value="">Sin rol (usuario normal)</option>
                      {PLATFORM_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {PLATFORM_ROLE_LABELS[role]}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <SubmitButton>Guardar rol</SubmitButton>
                </div>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted-foreground">
                El rol de esta cuenta no se puede cambiar desde aquí.
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}

      <AccountCard account={account} />
    </>
  );
}
