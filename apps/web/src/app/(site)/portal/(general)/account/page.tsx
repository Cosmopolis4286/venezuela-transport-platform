import {
  LEGAL_VERSION,
  PLATFORM_ROLE_LABELS,
  type OrganizationMembershipSummary,
} from '@vtp/shared-types';
import { ArrowRight, Bell, Check, Circle, ShieldCheck, UserRoundCheck } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { ContactVerify } from '@/components/portal/contact-verify';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { PhotoPicker } from '@/components/portal/photo-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { getCurrentUser } from '@/lib/server/session';
import { AccessCard } from './access-card';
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
    { done: !!user.firstName && !!user.lastName, label: 'Nombre y apellido', href: '#datos' },
    {
      done: user.emailVerified,
      label: 'Correo verificado',
      hint: 'Para recibir tu boleto y recuperar la cuenta.',
      href: '#contacto',
    },
    {
      done: user.phoneVerified,
      label: 'Teléfono verificado',
      hint: 'Para avisos del viaje y el conductor.',
      href: '#contacto',
    },
    {
      done: user.termsVersion === LEGAL_VERSION,
      label: 'Términos al día',
      hint: 'Acepta la versión vigente al iniciar sesión.',
      href: '/portal/account/privacy',
    },
  ];
  const next = steps.find((step) => !step.done);
  const percent = Math.round((steps.filter((step) => step.done).length / steps.length) * 100);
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
      <Card className="overflow-hidden p-0">
        <div aria-hidden className="h-20 bg-gradient-to-r from-navy via-navy to-teal sm:h-24" />
        <CardContent className="flex flex-col gap-4 px-6 pt-0 pb-6 sm:flex-row sm:items-end">
          <Avatar className="-mt-10 h-20 w-20 border-4 border-card shadow-sm">
            {user.profilePhotoUpdatedAt ? (
              <AvatarImage
                src={`/portal/account/profile-photo?v=${encodeURIComponent(user.profilePhotoUpdatedAt)}`}
                alt={`Foto de ${name}`}
              />
            ) : null}
            <AvatarFallback className="bg-navy text-xl font-semibold text-white">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">{name}</h2>
              {user.identityVerified ? <Badge variant="success">Identidad verificada</Badge> : null}
              {user.platformRole ? (
                <Badge variant="secondary">{PLATFORM_ROLE_LABELS[user.platformRole]}</Badge>
              ) : null}
            </div>
            <p className="text-sm break-words text-muted-foreground">
              {[user.email, user.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
            </p>
            <p className="text-xs text-muted-foreground">Cuenta creada en {since}</p>
          </div>
          <div className="flex items-center gap-3 sm:ml-auto">
            <svg
              viewBox="0 0 36 36"
              className="h-14 w-14 -rotate-90"
              role="img"
              aria-label={`Perfil al ${percent}%`}
            >
              <circle
                cx="18"
                cy="18"
                r="15.9"
                fill="none"
                strokeWidth="3.5"
                className="stroke-muted"
              />
              <circle
                cx="18"
                cy="18"
                r="15.9"
                fill="none"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={`${percent} 100`}
                pathLength={100}
                className="stroke-teal"
              />
            </svg>
            <div className="text-sm leading-tight">
              <p className="font-semibold">{percent}%</p>
              <p className="text-xs text-muted-foreground">del perfil</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {next ? (
        <Link
          href={next.href}
          className="group flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4 transition-colors hover:bg-teal-100 focus-visible:ring-2 focus-visible:ring-teal focus-visible:outline-none"
        >
          <UserRoundCheck className="h-5 w-5 shrink-0 text-teal" aria-hidden />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold">
              Siguiente paso: {next.label.toLowerCase()}
            </span>
            {next.hint ? <span className="text-xs text-muted-foreground">{next.hint}</span> : null}
          </span>
          <ArrowRight
            className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
            aria-hidden
          />
        </Link>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        {(
          [
            {
              href: '/portal/account/security',
              icon: ShieldCheck,
              title: 'Seguridad',
              hint: 'Contraseña y sesiones abiertas',
            },
            {
              href: '/portal/account/notifications',
              icon: Bell,
              title: 'Avisos',
              hint: 'Qué recibes y por dónde',
            },
            {
              href: '/portal/account/privacy',
              icon: Check,
              title: 'Privacidad',
              hint: 'Tus datos y términos',
            },
          ] as const
        ).map(({ href, icon: Icon, title, hint }) => (
          <Link
            key={href}
            href={href}
            className="flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-teal focus-visible:outline-none"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal">
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold">{title}</span>
              <span className="text-xs text-muted-foreground">{hint}</span>
            </span>
          </Link>
        ))}
      </div>

      <Card id="foto" className="scroll-mt-24">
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
            <PhotoPicker initials={initials} />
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
        <Card id="datos" className="scroll-mt-24">
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Datos personales</CardTitle>
              <CardDescription>
                Así aparecerás en tus boletos y ante los conductores.
              </CardDescription>
            </div>
            {user.firstName && user.lastName ? (
              // The name is on tickets and in the paperwork: it is not edited here.
              <>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <dt className="text-sm text-muted-foreground">Nombre</dt>
                    <dd className="font-medium">{user.firstName}</dd>
                  </div>
                  <div className="flex flex-col gap-1">
                    <dt className="text-sm text-muted-foreground">Apellido</dt>
                    <dd className="font-medium">{user.lastName}</dd>
                  </div>
                </dl>
                <p className="text-sm text-muted-foreground">
                  Tu nombre no se puede cambiar porque aparece en tus boletos. Si tiene un error,
                  escribe a soporte desde{' '}
                  <Link href="/portal/help" className="underline">
                    Ayuda
                  </Link>
                  .
                </p>
              </>
            ) : (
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
            )}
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
                    {step.done ? (
                      step.label
                    ) : (
                      <Link
                        href={step.href}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {step.label}
                      </Link>
                    )}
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

      <Card id="contacto" className="scroll-mt-24">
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

      <AccessCard platformRole={user.platformRole ?? null} memberships={memberships} />
    </>
  );
}
