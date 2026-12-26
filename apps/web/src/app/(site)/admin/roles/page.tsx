import {
  ADMIN_ONLY_PERMISSIONS,
  PLATFORM_PERMISSIONS,
  PLATFORM_PERMISSION_LABELS,
  PLATFORM_ROLE_LABELS,
  type PlatformRoleSetting,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { saveRolePermissions } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Roles y permisos' };

export default function RolesPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Roles />
    </Suspense>
  );
}

async function Roles() {
  await requirePlatformPermission('staff.manage');
  const roles = await apiFetch<PlatformRoleSetting[]>('/admin/platform-roles');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/accounts" className="text-sm text-muted-foreground hover:underline">
          ← Usuarios
        </Link>
        <PageTitle>Roles y permisos</PageTitle>
        <p className="text-sm text-muted-foreground">
          Marca qué puede hacer cada rol del personal. Los cambios rigen desde ya (en todas las
          instancias del servidor, en unos segundos) y quedan en el historial de cambios.
          Administración siempre tiene todo y solo ella gestiona usuarios y roles, para que nunca
          quedes sin acceso. Los roles se asignan a cada persona en su ficha de Usuarios.
        </p>
      </div>
      <PortalStats>
        {roles.map((role) => (
          <PortalStat
            key={role.role}
            label={PLATFORM_ROLE_LABELS[role.role]}
            value={role.permissions.length}
            note={
              role.locked
                ? 'Todo, sin editar'
                : `${role.permissions.filter((p) => role.defaults.includes(p) === false).length + role.defaults.filter((p) => !role.permissions.includes(p)).length} cambios sobre el rol de fábrica`
            }
          />
        ))}
      </PortalStats>
      {roles.map((role) => (
        <Card key={role.role}>
          <CardContent className="flex flex-col gap-3 p-6">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>{PLATFORM_ROLE_LABELS[role.role]}</CardTitle>
              {role.locked ? <Badge variant="secondary">Todo, sin editar</Badge> : null}
            </div>
            <ActionForm action={saveRolePermissions} hidden={{ role: role.role }}>
              <ul className="grid gap-2 text-sm sm:grid-cols-2">
                {PLATFORM_PERMISSIONS.map((permission) => {
                  const adminOnly = ADMIN_ONLY_PERMISSIONS.includes(permission);
                  const isDefault = role.defaults.includes(permission);
                  return (
                    <li key={permission}>
                      <label className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          name="permission"
                          value={permission}
                          defaultChecked={role.permissions.includes(permission)}
                          disabled={role.locked || adminOnly}
                          className="mt-1"
                        />
                        <span>
                          {PLATFORM_PERMISSION_LABELS[permission]}
                          {!role.locked &&
                          !adminOnly &&
                          isDefault !== role.permissions.includes(permission) ? (
                            <span className="text-muted-foreground"> (cambiado)</span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {role.locked ? null : (
                <div className="flex flex-wrap items-center gap-3">
                  <SubmitButton
                    confirm="Las personas con este rol ganan o pierden estos permisos desde ya, en todas las sesiones, y el cambio queda en el historial."
                    confirmTitle={`¿Guardar los permisos de ${PLATFORM_ROLE_LABELS[role.role]}?`}
                    confirmLabel="Sí, guardar"
                  >
                    Guardar permisos
                  </SubmitButton>
                  <CardDescription>
                    Los marcados «(cambiado)» difieren de lo que trae el rol de fábrica.
                  </CardDescription>
                </div>
              )}
            </ActionForm>
          </CardContent>
        </Card>
      ))}
    </>
  );
}
