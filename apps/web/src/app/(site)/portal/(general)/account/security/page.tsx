import type { AccountSessionsResponse } from '@vtp/shared-types';
import { Monitor, Smartphone } from 'lucide-react';
import { Suspense } from 'react';
import { CrumbLabel } from '@/components/layout/crumb';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { PasswordForm } from '@/components/portal/password-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { describeDevice, lastSeenText } from '@/lib/devices';
import { apiFetch } from '@/lib/server/api';
import { closeOtherSessions, closeSession } from '../actions';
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
  const { hasPassword, sessions } = await apiFetch<AccountSessionsResponse>('/me/sessions');
  return (
    <>
      <Card>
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

      <Card>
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
                <SubmitButton variant="outline" size="sm">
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
