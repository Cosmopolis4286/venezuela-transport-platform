import {
  LEGAL_VERSION,
  ORGANIZATION_ROLE_LABELS,
  ORGANIZATION_PERMISSION_LABELS,
  ORGANIZATION_ROLE_DESCRIPTIONS,
  ORGANIZATION_ROLE_GROUPS,
  ORGANIZATION_TYPE_LABELS,
  ORGANIZATION_STATUS_LABELS,
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLE_DESCRIPTIONS,
  type OrganizationMembershipSummary,
} from '@vtp/shared-types';
import { Check, Circle } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { ContactVerify } from '@/components/portal/contact-verify';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { getCurrentUser } from '@/lib/server/session';
import { removeProfilePhoto, updateProfile, uploadProfilePhoto } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function AccountPage({ searchParams }: PageProps<'/portal/account'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Profile searchParams={searchParams} />
    </Suspense>
  );
}

async function Profile({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [user, memberships] = await Promise.all([
    getCurrentUser(),
    apiFetch<OrganizationMembershipSummary[]>('/me/organizations'),
  ]);
  const fromApp = (await searchParams).app === '1';
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || 'Sin nombre';
  const initials =
    [user.firstName, user.lastName]
      .filter(Boolean)
      .map((n) => n![0])
      .join('')
      .toUpperCase() || '?';
  const steps = [
    { done: !!user.firstName && !!user.lastName, label: 'Nombre y apellido' },
    {
      done: user.emailVerified,
      label: 'Correo verificado',
      hint: 'Para recibir tu boleto y recuperar la cuenta.',
    },
    {
      done: user.phoneVerified,
      label: 'Teléfono verificado',
      hint: 'Para avisos del viaje y el conductor.',
    },
    { done: user.termsVersion === LEGAL_VERSION, label: 'Términos al día' },
  ];
  const done = steps.filter((step) => step.done).length;
  const since = new Intl.DateTimeFormat('es-VE', { month: 'long', year: 'numeric' }).format(
    new Date(user.createdAt),
  );
  return (
    <>
      {fromApp ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Tu rol se usa desde la app</CardTitle>
            <CardDescription>
              Los conductores trabajan desde la app VTP Transportistas; el portal web es para
              quienes administran una empresa, línea o terminal.
            </CardDescription>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
          <Avatar className="h-16 w-16">
            {user.profilePhotoUpdatedAt ? (
              <AvatarImage
                src={`/portal/account/profile-photo?v=${encodeURIComponent(user.profilePhotoUpdatedAt)}`}
                alt={`Foto de ${name}`}
              />
            ) : null}
            <AvatarFallback className="bg-navy text-lg font-semibold text-white">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle>{name}</CardTitle>
            <p className="text-sm break-words text-muted-foreground">
              {[user.email, user.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
            </p>
            <p className="text-xs text-muted-foreground">Cuenta creada en {since}</p>
          </div>
          {user.identityVerified ? (
            <Badge variant="success" className="sm:ml-auto">
              Identidad verificada
            </Badge>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-center">
          <div className="flex-1">
            <CardTitle>Foto de perfil</CardTitle>
            <CardDescription>
              La misma foto se utiliza en el portal y en las aplicaciones VTP. Solo tú y los
              servicios autenticados pueden verla.
            </CardDescription>
          </div>
          <ActionForm action={uploadProfilePhoto} className="flex flex-wrap items-center gap-2">
            <Label htmlFor="profilePhoto" className="sr-only">
              Seleccionar foto
            </Label>
            <Input
              id="profilePhoto"
              name="file"
              type="file"
              accept="image/jpeg,image/png"
              required
              className="max-w-xs"
            />
            <SubmitButton>Subir foto</SubmitButton>
          </ActionForm>
          {user.profilePhotoUpdatedAt ? (
            <ActionForm action={removeProfilePhoto}>
              <SubmitButton variant="outline">Quitar foto</SubmitButton>
            </ActionForm>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Datos personales</CardTitle>
              <CardDescription>
                Así aparecerás en tus boletos y ante los conductores.
              </CardDescription>
            </div>
            <ActionForm action={updateProfile}>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="firstName">Nombre</Label>
                  <Input
                    id="firstName"
                    name="firstName"
                    defaultValue={user.firstName ?? ''}
                    required
                    maxLength={80}
                    autoComplete="given-name"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="lastName">Apellido</Label>
                  <Input
                    id="lastName"
                    name="lastName"
                    defaultValue={user.lastName ?? ''}
                    required
                    maxLength={80}
                    autoComplete="family-name"
                  />
                </div>
              </div>
              <div>
                <SubmitButton>Guardar</SubmitButton>
              </div>
            </ActionForm>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <div className="flex items-baseline justify-between gap-2">
              <CardTitle>Tu perfil está al {Math.round((done / steps.length) * 100)}%</CardTitle>
              <span className="text-sm text-muted-foreground">
                {done} de {steps.length}
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label="Perfil completo"
              aria-valuemin={0}
              aria-valuemax={steps.length}
              aria-valuenow={done}
            >
              <div
                className="h-full rounded-full bg-teal transition-all"
                style={{ width: `${(done / steps.length) * 100}%` }}
              />
            </div>
            <ul className="flex flex-col gap-2 text-sm">
              {steps.map((step) => (
                <li key={step.label} className="flex items-start gap-2">
                  {step.done ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                  <span className={step.done ? 'text-muted-foreground' : undefined}>
                    {step.label}
                    {!step.done && step.hint ? (
                      <span className="block text-xs text-muted-foreground">{step.hint}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Correo y teléfono</CardTitle>
            <CardDescription>
              Con ellos inicias sesión y te llegan los avisos. Cada cambio se confirma con un
              código.
            </CardDescription>
          </div>
          <ul className="flex flex-col divide-y">
            {(
              [
                { kind: 'email', label: 'Correo', value: user.email, verified: user.emailVerified },
                {
                  kind: 'phone',
                  label: 'Teléfono',
                  value: user.phone,
                  verified: user.phoneVerified,
                },
              ] as const
            ).map((contact) => (
              <li
                key={contact.kind}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">{contact.label}</span>
                  <span className="text-sm font-medium break-words">
                    {contact.value ?? 'No agregado'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {contact.value ? (
                    <Badge variant={contact.verified ? 'success' : 'warning'}>
                      {contact.verified ? 'Verificado' : 'Sin verificar'}
                    </Badge>
                  ) : null}
                  <ContactVerify
                    kind={contact.kind}
                    current={contact.value}
                    verified={contact.verified}
                  />
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div>
            <CardTitle>Tu identidad y nivel de acceso en VTP</CardTitle>
            <CardDescription>
              Tu cuenta personal identifica quién eres. Los roles determinan qué puedes hacer y en
              qué ámbito.
            </CardDescription>
          </div>
          {user.platformRole ? (
            <div className="rounded-lg border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default">Personal interno de VTP</Badge>
                <Badge variant="secondary">{PLATFORM_ROLE_LABELS[user.platformRole]}</Badge>
              </div>
              <p className="mt-2 text-sm">{PLATFORM_ROLE_DESCRIPTIONS[user.platformRole]}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Este rol opera a nivel de toda la plataforma y es independiente de los cargos que
                puedas tener en empresas o terminales.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border p-4">
              <Badge variant="secondary">Usuario de la red de transporte</Badge>
              <p className="mt-2 text-sm text-muted-foreground">
                No tienes un cargo interno de administración de VTP. Tus accesos operativos
                provienen de las organizaciones a las que perteneces.
              </p>
            </div>
          )}
          <div className="flex flex-col gap-3">
            <div>
              <p className="text-sm font-semibold">
                Jerarquía de responsabilidades dentro de una organización
              </p>
              <p className="text-xs text-muted-foreground">
                Es una guía de estructura, no una herencia automática de permisos: cada cargo
                conserva únicamente sus permisos asignados.
              </p>
            </div>
            {ORGANIZATION_ROLE_GROUPS.map((group) => (
              <div key={group.label} className="rounded-lg border p-3">
                <p className="text-sm font-semibold">{group.label}</p>
                <p className="mb-2 text-xs text-muted-foreground">{group.description}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.roles.map((role) => (
                    <div key={role} className="text-sm">
                      <span className="font-medium">{ORGANIZATION_ROLE_LABELS[role]}</span>
                      <p className="text-xs text-muted-foreground">
                        {ORGANIZATION_ROLE_DESCRIPTIONS[role]}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">Tus cargos y organizaciones</p>
            {memberships.length ? (
              <ul className="flex flex-col divide-y">
                {memberships.map((membership) => (
                  <li
                    key={membership.organization.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        {membership.organization.tradeName ?? membership.organization.legalName}
                      </span>
                      <Badge variant="secondary">{ORGANIZATION_ROLE_LABELS[membership.role]}</Badge>
                      <Badge
                        variant={
                          membership.organization.status === 'active' ? 'success' : 'warning'
                        }
                      >
                        {ORGANIZATION_STATUS_LABELS[membership.organization.status]}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {ORGANIZATION_TYPE_LABELS[membership.organization.type]} ·{' '}
                      {ORGANIZATION_ROLE_DESCRIPTIONS[membership.role]}
                    </p>
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        Permisos efectivos
                      </p>
                      {/* Show the effective permissions returned for this membership, not a role template. */}
                      <ul className="mt-1 flex flex-wrap gap-1.5">
                        {membership.permissions.map((permission) => (
                          <li key={permission} className="rounded-md bg-muted px-2 py-1 text-xs">
                            {ORGANIZATION_PERMISSION_LABELS[permission]}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Aún no perteneces a una empresa, línea o terminal. Cuando aceptes una invitación,
                aquí aparecerá tu cargo y sus permisos.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <p className="text-sm text-muted-foreground">
        ¿Más protección? Cambia tu contraseña y revisa tus sesiones en{' '}
        <Link href="/portal/account/security" className="underline underline-offset-4">
          Seguridad
        </Link>
        .
      </p>
    </>
  );
}
