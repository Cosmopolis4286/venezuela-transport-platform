import {
  ACCESS_CODE_STATUS_LABELS,
  ORGANIZATION_ROLE_LABELS,
  ROLES_BY_ORGANIZATION_TYPE,
  roleHasPermission,
  type AccessCode,
  type DriverPhotoForReview,
  type OrganizationInvitation,
  type OrganizationMember,
  type OrganizationType,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { DriverPhotoQueue } from '@/components/portal/driver-photo-queue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDate } from '@/lib/labels';
import { filterMembers, memberName, roleCounts } from '@/lib/team-list';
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
} from '../../../actions';

export default function TeamPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/team'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Team params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Team({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const raw = await searchParams;
  const q = (typeof raw.q === 'string' ? raw.q : '').slice(0, 60);
  const roleParam = typeof raw.role === 'string' ? raw.role : '';
  const { organization, role, permissions } = await requireOrganizationPermission(
    organizationId,
    'members.view',
  );
  const canManage = permissions.includes('members.manage');
  return (
    <>
      <PageTitle>Equipo</PageTitle>
      <p className="text-sm text-muted-foreground">
        Las personas que trabajan con {organization.tradeName ?? organization.legalName}: quién
        puede hacer qué, las invitaciones pendientes y los conductores sin correo.
      </p>
      <Members
        organizationId={organization.id}
        type={organization.type}
        canManage={canManage}
        myRole={role}
        q={q}
        roleParam={roleParam}
      />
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
    </>
  );
}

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
  q,
  roleParam,
}: {
  organizationId: string;
  type: OrganizationType;
  canManage: boolean;
  myRole: string;
  q: string;
  roleParam: string;
}) {
  const all = await apiFetch<OrganizationMember[]>(`/organizations/${organizationId}/members`);
  const isOwner = myRole === 'owner';
  const counts = roleCounts(all);
  const roleFilter = counts.find((c) => c.role === roleParam)?.role ?? null;
  const members = filterMembers(all, q, roleFilter, (r) => ORGANIZATION_ROLE_LABELS[r]);
  const root = `/portal/organizations/${organizationId}/team`;
  const href = (role: string | null) => {
    const params = new URLSearchParams();
    if (role) params.set('role', role);
    if (q) params.set('q', q);
    const qs = params.toString();
    return qs ? `${root}?${qs}` : root;
  };
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <CardTitle>
          Equipo ({members.length}
          {members.length !== all.length ? ` de ${all.length}` : ''})
        </CardTitle>
        {all.length > 1 ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              href={href(null)}
              aria-current={roleFilter ? undefined : 'true'}
              className={
                'rounded-full border px-3 py-1 hover:bg-muted ' +
                (roleFilter ? '' : 'border-primary bg-primary/10 font-medium')
              }
            >
              Todos ({all.length})
            </Link>
            {counts.map((c) => (
              <Link
                key={c.role}
                href={href(c.role)}
                aria-current={roleFilter === c.role ? 'true' : undefined}
                className={
                  'rounded-full border px-3 py-1 hover:bg-muted ' +
                  (roleFilter === c.role ? 'border-primary bg-primary/10 font-medium' : '')
                }
              >
                {ORGANIZATION_ROLE_LABELS[c.role]} ({c.count})
              </Link>
            ))}
          </div>
        ) : null}
        {all.length > 6 ? (
          <form className="flex flex-wrap items-center gap-2" role="search">
            {roleFilter ? <input type="hidden" name="role" value={roleFilter} /> : null}
            <Input
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Buscar por nombre, correo o teléfono"
              aria-label="Buscar a alguien del equipo"
              className="max-w-sm"
            />
            <Button type="submit" size="sm" variant="outline">
              Buscar
            </Button>
          </form>
        ) : null}
        {members.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nadie coincide con este filtro.</p>
        ) : null}
        {all.length === 1 && canManage ? (
          <p className="rounded-md border px-3 py-2 text-sm">
            Por ahora solo estás tú.{' '}
            <a href="#equipo" className="text-primary hover:underline">
              Invita a tus conductores y a tu personal
            </a>
            .
          </p>
        ) : null}
        <ul className="flex flex-col divide-y">
          {members.map((member) => {
            const name = memberName(member);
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
                      <SubmitButton
                        confirm="La persona pierde el acceso a esta empresa."
                        confirmTitle="¿Quitar a este miembro?"
                        confirmLabel="Sí, quitar"
                        size="sm"
                        variant="ghost"
                      >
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
    <Card id="equipo">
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
                  <SubmitButton
                    confirm="La invitación deja de servir."
                    confirmTitle="¿Revocar la invitación?"
                    confirmLabel="Sí, revocar"
                    size="sm"
                    variant="ghost"
                  >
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
                    <SubmitButton
                      confirm="El código deja de servir y quien lo recibió ya no podrá usarlo."
                      confirmTitle="¿Anular el código?"
                      confirmLabel="Sí, anular"
                      size="sm"
                      variant="ghost"
                    >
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
