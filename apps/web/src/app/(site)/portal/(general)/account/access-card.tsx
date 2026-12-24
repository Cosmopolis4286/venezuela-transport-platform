import {
  ORGANIZATION_PERMISSION_LABELS,
  ORGANIZATION_ROLE_DESCRIPTIONS,
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_STATUS_LABELS,
  ORGANIZATION_TYPE_LABELS,
  PLATFORM_ROLE_DESCRIPTIONS,
  PLATFORM_ROLE_LABELS,
  type OrganizationMembershipSummary,
  type PlatformRole,
} from '@vtp/shared-types';
import { Building2, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { visibleRoleGroups } from '@/lib/role-visibility';

/**
 * What the person can do in VTP, by position. Only people who have one (VTP staff or members of
 * an organization) get this card: a passenger has no position to explain. Each person reads
 * their own positions and permissions, and the structure from their level down, never above it.
 */
export function AccessCard({
  platformRole,
  memberships,
}: {
  platformRole: PlatformRole | null;
  memberships: OrganizationMembershipSummary[];
}) {
  if (!platformRole && memberships.length === 0) return null;
  const groups = visibleRoleGroups(memberships.map((membership) => membership.role));
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ShieldCheck className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <CardTitle>Tu acceso en VTP</CardTitle>
            <CardDescription>
              Lo que puedes hacer depende de tu cargo. Solo tú ves esta información.
            </CardDescription>
          </div>
        </div>

        {platformRole ? (
          <div className="rounded-lg border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">Personal interno de VTP</Badge>
              <Badge variant="secondary">{PLATFORM_ROLE_LABELS[platformRole]}</Badge>
            </div>
            <p className="mt-2 text-sm">{PLATFORM_ROLE_DESCRIPTIONS[platformRole]}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              Este cargo opera en toda la plataforma y es independiente de los que tengas en
              empresas o terminales.
            </p>
          </div>
        ) : null}

        {memberships.length > 0 ? (
          <section aria-label="Tus cargos" className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold">Tus cargos y organizaciones</h2>
            <ul className="flex flex-col gap-3">
              {memberships.map((membership) => (
                <li
                  key={membership.organization.id}
                  className="flex flex-col gap-2 rounded-lg border p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden />
                    <span className="font-medium">
                      {membership.organization.tradeName ?? membership.organization.legalName}
                    </span>
                    <Badge
                      variant={membership.organization.status === 'active' ? 'success' : 'warning'}
                    >
                      {ORGANIZATION_STATUS_LABELS[membership.organization.status]}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {ORGANIZATION_TYPE_LABELS[membership.organization.type]}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{ORGANIZATION_ROLE_LABELS[membership.role]}</Badge>
                    <span className="text-sm text-muted-foreground">
                      {ORGANIZATION_ROLE_DESCRIPTIONS[membership.role]}
                    </span>
                  </div>
                  <details>
                    <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                      Lo que puedes hacer con este cargo ({membership.permissions.length})
                    </summary>
                    {/* The effective permissions the API returned for this membership. */}
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {membership.permissions.map((permission) => (
                        <li key={permission} className="rounded-md bg-muted px-2 py-1 text-xs">
                          {ORGANIZATION_PERMISSION_LABELS[permission]}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="text-sm text-muted-foreground">
            No perteneces a ninguna empresa, línea o terminal.
          </p>
        )}

        {groups.length > 0 ? (
          <details className="flex flex-col gap-3 rounded-lg border p-3">
            <summary className="cursor-pointer list-none text-sm font-semibold marker:hidden">
              Cómo se organizan los cargos
              <span className="block text-xs font-normal text-muted-foreground">
                Desde tu nivel hacia abajo. Cada cargo conserva solo sus permisos: subir de nivel no
                da más permisos por sí solo.
              </span>
            </summary>
            {groups.map((group) => (
              <div key={group.label} className="mt-3 rounded-lg border p-3">
                <p className="text-sm font-semibold">{group.label}</p>
                <p className="mb-2 text-xs text-muted-foreground">{group.description}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.roles.map(({ role, own }) => (
                    <div key={role} className="text-sm">
                      <span className="font-medium">{ORGANIZATION_ROLE_LABELS[role]}</span>
                      {own ? (
                        <Badge variant="success" className="ml-2">
                          Tu cargo
                        </Badge>
                      ) : null}
                      <p className="text-xs text-muted-foreground">
                        {ORGANIZATION_ROLE_DESCRIPTIONS[role]}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}
