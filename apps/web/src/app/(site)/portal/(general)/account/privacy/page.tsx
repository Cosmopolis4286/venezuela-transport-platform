import { LEGAL_PAGES, LEGAL_VERSION } from '@vtp/shared-types';
import { FileText, Lock } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { CrumbLabel } from '@/components/layout/crumb';
import { AccountHero } from '@/components/portal/account-hero';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getCurrentUser } from '@/lib/server/session';
import { deleteAccount } from '../../../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function PrivacyPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <CrumbLabel label="Privacidad" />
      <Privacy />
    </Suspense>
  );
}

async function Privacy() {
  const user = await getCurrentUser();
  const accepted = user.termsVersion === LEGAL_VERSION;
  const kept = [
    ['Cuenta', [user.firstName, user.lastName].filter(Boolean).join(' ') || 'Sin nombre'],
    ['Correo', user.email ?? 'Sin correo'],
    ['Teléfono', user.phone ?? 'Sin teléfono'],
    ['Identidad', user.identityVerified ? 'Verificada' : 'Sin verificar'],
  ] as const;
  return (
    <>
      <AccountHero
        icon={Lock}
        title="Tu privacidad"
        description="Qué datos tenemos de ti, qué aceptaste y cómo borrar tu cuenta."
        status={
          accepted
            ? { label: 'Términos al día', tone: 'success' }
            : { label: 'Falta aceptar los Términos', tone: 'warning' }
        }
      />
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Términos y privacidad</CardTitle>
            <CardDescription>
              {accepted
                ? `Aceptaste los Términos y la Política de Privacidad (versión ${LEGAL_VERSION}).`
                : 'Todavía no aceptaste la versión vigente de los Términos y la Política de Privacidad. Se te pedirá al iniciar sesión.'}
            </CardDescription>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {[
              ['Términos y condiciones', LEGAL_PAGES.terms],
              ['Política de privacidad', LEGAL_PAGES.privacy],
            ].map(([label, page]) => (
              <li key={page}>
                <Link
                  href={`/es/legal/${page}`}
                  className="flex items-center gap-2 rounded-md border p-3 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <FileText className="h-4 w-4 text-muted-foreground" aria-hidden />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Los datos de tu cuenta</CardTitle>
            <CardDescription>
              Esto es lo que guardamos en tu perfil. Los cambios de contacto se hacen en Mi cuenta;
              el nombre lo corrige soporte.
            </CardDescription>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            {kept.map(([label, value]) => (
              <div key={label} className="flex flex-col gap-0.5">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-sm font-medium break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card className="border-destructive/40">
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Borrar mi cuenta</CardTitle>
            <CardDescription>No se puede deshacer.</CardDescription>
            <div className="grid gap-4 pt-2 text-sm sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <p className="font-medium">Qué pasa</p>
                <ul className="list-disc pl-5 text-muted-foreground">
                  <li>Se borran tu correo, teléfono, nombre y contraseña.</li>
                  <li>Se cierran todas tus sesiones y sales de tus organizaciones.</li>
                  <li>
                    Lo que la ley obliga a conservar (reservas, pagos, listas de pasajeros) queda
                    guardado sin vínculo con tu cuenta.
                  </li>
                </ul>
              </div>
              <div className="flex flex-col gap-1">
                <p className="font-medium">Antes de borrar</p>
                <ul className="list-disc pl-5 text-muted-foreground">
                  <li>No debes tener viajes pagados pendientes.</li>
                  <li>Ni pagos en verificación ni reembolsos por recibir.</li>
                  <li>Ni ser el único dueño de una organización.</li>
                </ul>
              </div>
            </div>
          </div>
          <ActionForm action={deleteAccount}>
            <div className="flex flex-wrap items-end gap-2">
              <Input
                name="confirm"
                required
                pattern="BORRAR"
                title="Escribe BORRAR en mayúsculas"
                autoComplete="off"
                className="w-48"
                placeholder="Escribe BORRAR"
                aria-label="Escribe BORRAR para confirmar"
              />
              <SubmitButton
                confirm="Se borra tu cuenta y tus datos personales. No se puede deshacer."
                confirmTitle="¿Borrar tu cuenta?"
                confirmLabel="Sí, borrar mi cuenta"
                variant="destructive"
              >
                Borrar mi cuenta
              </SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
