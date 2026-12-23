import { LEGAL_PAGES, LEGAL_VERSION } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { CrumbLabel } from '@/components/layout/crumb';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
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
  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Términos y privacidad</CardTitle>
            <Badge variant={accepted ? 'success' : 'warning'}>
              {accepted ? 'Términos al día' : 'Falta aceptar los Términos'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {accepted
              ? `Aceptaste los Términos y la Política de Privacidad (versión ${LEGAL_VERSION}).`
              : 'Todavía no aceptaste la versión vigente de los Términos y la Política de Privacidad.'}
          </p>
          <p className="text-sm">
            <Link href={`/es/legal/${LEGAL_PAGES.terms}`} className="underline underline-offset-4">
              Términos
            </Link>{' '}
            ·{' '}
            <Link
              href={`/es/legal/${LEGAL_PAGES.privacy}`}
              className="underline underline-offset-4"
            >
              Privacidad
            </Link>
          </p>
        </CardContent>
      </Card>
      <Card className="border-destructive/40">
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Borrar mi cuenta</CardTitle>
            <CardDescription>
              Se borran tu correo, teléfono, nombre y contraseña, se cierran todas tus sesiones y
              sales de tus organizaciones. Lo que la ley obliga a conservar (reservas, pagos, listas
              de pasajeros) queda guardado sin vínculo con tu cuenta. No se puede deshacer. Antes no
              debes tener viajes pagados pendientes, pagos en verificación ni reembolsos por
              recibir, ni ser el único dueño de una organización.
            </CardDescription>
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
              <SubmitButton variant="destructive">Borrar mi cuenta</SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
