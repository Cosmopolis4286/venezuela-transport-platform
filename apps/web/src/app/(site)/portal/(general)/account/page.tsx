import {
  LEGAL_VERSION,
  ORGANIZATION_ROLE_LABELS,
  type OrganizationMembershipSummary,
} from '@vtp/shared-types';
import { Check, Circle } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { ContactVerify } from '@/components/portal/contact-verify';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { getCurrentUser } from '@/lib/server/session';
import { updateProfile } from './actions';

export default function AccountPage({ searchParams }: PageProps<'/portal/account'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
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

      {memberships.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Mis organizaciones</CardTitle>
            <ul className="flex flex-col divide-y">
              {memberships.map((membership) => (
                <li
                  key={membership.organization.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <span className="text-sm font-medium">
                    {membership.organization.tradeName ?? membership.organization.legalName}
                  </span>
                  <Badge variant="secondary">{ORGANIZATION_ROLE_LABELS[membership.role]}</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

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
