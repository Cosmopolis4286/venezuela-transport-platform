import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { requirePlatformPermission } from '@/lib/server/session';
import { createAccount } from '../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Nuevo usuario' };

export default function NewUserPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <NewUser />
    </Suspense>
  );
}

async function NewUser() {
  await requirePlatformPermission('staff.manage');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/accounts" className="text-sm text-muted-foreground hover:underline">
          ← Usuarios
        </Link>
        <PageTitle>Nuevo usuario</PageTitle>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardDescription>
            Pon al menos un correo o un teléfono. Sin contraseña, la persona entra con un código que
            le llega a ese contacto. El rol de plataforma se da después, en su ficha.
          </CardDescription>
          <ActionForm action={createAccount}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm">
                Nombre
                <Input name="firstName" maxLength={80} required />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Apellido
                <Input name="lastName" maxLength={80} required />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Correo
                <Input name="email" type="email" maxLength={254} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Teléfono
                <Input name="phone" maxLength={40} placeholder="0412 1234567" />
              </label>
              <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                Contraseña (opcional, mínimo 10 caracteres)
                <Input
                  name="password"
                  type="password"
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                />
              </label>
            </div>
            <SubmitButton>Crear usuario</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
