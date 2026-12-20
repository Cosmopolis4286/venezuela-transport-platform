import { LEGAL_PAGES, LEGAL_VERSION } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { isOperator } from '@/lib/server/portal-access';
import { getCurrentUser } from '@/lib/server/session';
import { deleteAccount } from '../../actions';

export default function AccountPage({ searchParams }: PageProps<'/portal/account'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando…</p>}>
      <Account searchParams={searchParams} />
    </Suspense>
  );
}

async function Account({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  const operator = await isOperator();
  const fromApp = (await searchParams).app === '1';
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ') || 'Sin nombre';
  const initials =
    [user.firstName, user.lastName]
      .filter(Boolean)
      .map((n) => n![0])
      .join('')
      .toUpperCase() || '?';
  const accepted = user.termsVersion === LEGAL_VERSION;
  return (
    <>
      <PageTitle>Mi cuenta</PageTitle>
      {operator ? null : (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>
              {fromApp ? 'Tu rol se usa desde la app' : 'Tu cuenta es de viajero'}
            </CardTitle>
            <CardDescription>
              {fromApp
                ? 'Los conductores trabajan desde la app VTP Transportistas; el portal web es para quienes administran una empresa, línea o terminal.'
                : 'El portal de operadores es para quienes administran una empresa, línea o terminal. Tus reservas y boletos están en el sitio público y en la app.'}
            </CardDescription>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link href="/es">Ir al sitio público</Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href="/portal/organizations/new">Registrar mi empresa o línea</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
          <Avatar className="h-16 w-16">
            <AvatarFallback className="bg-navy text-lg font-semibold text-white">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle>{name}</CardTitle>
            <p className="break-words text-sm text-muted-foreground">
              {[user.email, user.phone].filter(Boolean).join(' · ')}
            </p>
          </div>
          <Badge variant={accepted ? 'success' : 'warning'} className="sm:ml-auto">
            {accepted ? 'Términos al día' : 'Falta aceptar los Términos'}
          </Badge>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>Términos y privacidad</CardTitle>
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
