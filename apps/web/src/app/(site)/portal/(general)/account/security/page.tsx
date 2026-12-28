import type { AccountSessionsResponse, MfaStatus, PasskeysResponse } from '@vtp/shared-types';
import { Monitor, ShieldCheck, Smartphone } from 'lucide-react';
import { Suspense } from 'react';
import { CrumbLabel } from '@/components/layout/crumb';
import { AccountHero, type HeroCheck } from '@/components/portal/account-hero';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { PasswordForm } from '@/components/portal/password-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { describeDevice, lastSeenText } from '@/lib/devices';
import { apiFetch } from '@/lib/server/api';
import { getCurrentUser } from '@/lib/server/session';
import { closeOtherSessions, closeSession } from '../actions';
import { MfaCard } from './mfa-card';
import { PasskeysCard } from './passkeys-card';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function SecurityPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <CrumbLabel label="Seguridad" />
      <Security />
    </Suspense>
  );
}

async function Security() {
  const [{ hasPassword, sessions }, user, mfa, passkeys] = await Promise.all([
    apiFetch<AccountSessionsResponse>('/me/sessions'),
    getCurrentUser(),
    apiFetch<MfaStatus>('/me/mfa'),
    apiFetch<PasskeysResponse>('/me/passkeys'),
  ]);
  const checks: HeroCheck[] = [
    {
      done: hasPassword,
      label: 'Contraseña creada',
      hint: 'Con ella también entras con tu correo.',
      href: '#contrasena',
    },
    {
      done: user.emailVerified,
      label: 'Correo verificado',
      hint: 'Para recuperar la cuenta si olvidas la contraseña.',
      href: '/portal/account#contacto',
    },
    {
      done: mfa.enabled,
      label: 'Verificación en dos pasos',
      hint: 'Un código extra de tu app de autenticación al entrar.',
      href: '#dos-pasos',
    },
    {
      done: user.phoneVerified,
      label: 'Teléfono verificado',
      hint: 'Para entrar con un código y recibir avisos.',
      href: '/portal/account#contacto',
    },
  ];
  const score = checks.filter((check) => check.done).length;
  const others = sessions.filter((session) => !session.current).length;
  return (
    <>
      <AccountHero
        icon={ShieldCheck}
        title="Seguridad de tu cuenta"
        description={
          others === 0
            ? 'Solo este dispositivo tiene la sesión abierta.'
            : `Tienes ${others} ${others === 1 ? 'sesión abierta' : 'sesiones abiertas'} en otros dispositivos.`
        }
        status={
          score === checks.length
            ? { label: 'Protección alta', tone: 'success' }
            : score >= 3
              ? { label: 'Protección media', tone: 'warning' }
              : { label: 'Protección básica', tone: 'warning' }
        }
        checks={checks}
      />
      <PasskeysCard data={passkeys} />
      <MfaCard status={mfa} />
      <Card id="contrasena" className="scroll-mt-20">
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>{hasPassword ? 'Cambiar contraseña' : 'Crea una contraseña'}</CardTitle>
            <CardDescription>
              {hasPassword
                ? 'Al cambiarla cerramos tus sesiones en los otros dispositivos.'
                : 'Hoy entras con un código. Con una contraseña también puedes entrar con tu correo.'}
            </CardDescription>
          </div>
          <PasswordForm hasPassword={hasPassword} />
        </CardContent>
      </Card>

      <Card id="dispositivos" className="scroll-mt-20">
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle>Dispositivos con sesión abierta</CardTitle>
              <CardDescription>
                Si no reconoces alguno, ciérralo y cambia tu contraseña.
              </CardDescription>
            </div>
            {sessions.length > 1 ? (
              <ActionForm action={closeOtherSessions}>
                <SubmitButton
                  confirm="Se cierra tu sesión en todos los demás dispositivos."
                  confirmTitle="¿Cerrar las demás sesiones?"
                  confirmLabel="Cerrar las demás"
                  variant="outline"
                  size="sm"
                >
                  Cerrar las demás
                </SubmitButton>
              </ActionForm>
            ) : null}
          </div>
          <ul className="flex flex-col divide-y">
            {sessions.map((session) => {
              const Icon = session.client === 'web' ? Monitor : Smartphone;
              return (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">
                      {describeDevice(session.userAgent, session.client)}
                      {session.current ? (
                        <Badge variant="teal" className="ml-2">
                          Este dispositivo
                        </Badge>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Activo {lastSeenText(session.lastUsedAt)}
                      {session.ip ? ` · ${session.ip}` : ''}
                    </span>
                  </div>
                  {session.current ? null : (
                    <ActionForm action={closeSession} hidden={{ id: session.id }}>
                      <SubmitButton variant="ghost" size="sm">
                        Cerrar sesión
                      </SubmitButton>
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}
