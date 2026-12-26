import {
  ORGANIZATION_ROLE_LABELS,
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLES,
  userHasPermission,
  type AdminAccountDetail,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { closeAccountSessions, deleteAccount, setPlatformRole, updateAccount } from '../actions';
import { AccountCard } from '../account-card';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Usuario' };

export default function UserPage({ params }: PageProps<'/admin/accounts/[userId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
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
  const canGiveRoles = userHasPermission(viewer, 'staff.manage');
  const editable =
    canGiveRoles &&
    account.userId !== viewer.id &&
    !account.guest &&
    !account.codeOnly &&
    account.platformRole === null &&
    account.status !== 'deleted';
  const [firstName, ...rest] = (account.name ?? '').split(' ');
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

      {editable ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Editar datos</CardTitle>
            <CardDescription>
              Si cambias el correo o el teléfono, el nuevo contacto queda sin verificar y se cierran
              sus sesiones. Queda en la auditoría.
            </CardDescription>
            <ActionForm action={updateAccount} hidden={{ userId: account.userId }}>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-sm">
                  Nombre
                  <Input name="firstName" maxLength={80} required defaultValue={firstName ?? ''} />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Apellido
                  <Input name="lastName" maxLength={80} required defaultValue={rest.join(' ')} />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Correo
                  <Input
                    name="email"
                    type="email"
                    maxLength={254}
                    defaultValue={account.email ?? ''}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Teléfono
                  <Input name="phone" maxLength={40} defaultValue={account.phone ?? ''} />
                </label>
              </div>
              <SubmitButton
                confirm="Cambia el correo y el teléfono con los que esta persona entra y recibe avisos. Confirma que ya verificaste que la solicitud es suya."
                confirmTitle="¿Guardar los datos de la cuenta?"
                confirmLabel="Sí, guardar"
              >
                Guardar datos
              </SubmitButton>
            </ActionForm>
            <ActionForm action={closeAccountSessions} hidden={{ userId: account.userId }}>
              <SubmitButton
                confirm="Se cerrará la sesión de esta persona en todos sus dispositivos y tendrá que volver a entrar."
                confirmTitle="¿Cerrar todas sus sesiones?"
                confirmLabel="Cerrar sesiones"
                variant="outline"
              >
                Cerrar todas sus sesiones
              </SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}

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
                  <SubmitButton
                    confirm="El rol da (o quita) acceso a pantallas y acciones del personal de la plataforma desde ya. Los permisos de cada rol están en Roles y permisos."
                    confirmTitle="¿Cambiar el rol de la plataforma?"
                    confirmLabel="Sí, cambiar rol"
                  >
                    Guardar rol
                  </SubmitButton>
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

      {editable ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Borrar cuenta</CardTitle>
            <CardDescription>
              Borra los datos personales y cierra el acceso (como cuando la persona lo pide). Se
              conservan las reservas y pagos que la ley exige guardar. Se rechaza si tiene viajes
              próximos, pagos por revisar o devolver, o es la única dueña de una empresa. No se
              puede deshacer.
            </CardDescription>
            <ActionForm action={deleteAccount} hidden={{ userId: account.userId }}>
              <label className="flex flex-col gap-1 text-sm">
                Escribe BORRAR para confirmar
                <Input name="confirm" autoComplete="off" required />
              </label>
              <SubmitButton
                confirm="Se borra la cuenta y se anonimizan los datos personales de esta persona. No se puede deshacer."
                confirmTitle="¿Borrar esta cuenta?"
                confirmLabel="Sí, borrar la cuenta"
                variant="destructive"
              >
                Borrar cuenta
              </SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
