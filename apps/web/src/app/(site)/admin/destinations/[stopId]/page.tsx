import { LOCALES, type CatalogDestinationDetail } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { saveDestination } from '../actions';

export const metadata: Metadata = { title: 'Destino' };

const LOCALE_NAMES = { es: 'Español', en: 'English', 'pt-BR': 'Português' } as const;

export default function EditDestinationPage({ params }: PageProps<'/admin/destinations/[stopId]'>) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Edit params={params} />
    </Suspense>
  );
}

async function Edit({ params }: { params: Promise<{ stopId: string }> }) {
  await requirePlatformPermission('site.manage');
  const { stopId } = await params;
  const destination = await apiFetch<CatalogDestinationDetail>(
    `/admin/destinations/${encodeURIComponent(stopId)}`,
  );
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/destinations" className="text-sm text-muted-foreground hover:underline">
          ← Destinos
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">
          {destination.city}, {destination.state}
        </h1>
      </div>
      <Card>
        <CardContent className="p-6">
          <ActionForm action={saveDestination}>
            <input type="hidden" name="stopId" value={stopId} />
            <div className="grid gap-4 lg:grid-cols-3">
              {LOCALES.map((locale) => (
                <div key={locale} className="flex flex-col gap-2">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    {LOCALE_NAMES[locale]}
                  </p>
                  <label className="flex flex-col gap-1 text-xs">
                    Resumen (una línea)
                    <Input
                      name={`summary:${locale}`}
                      maxLength={300}
                      defaultValue={destination.content[locale]?.summary ?? ''}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    Foto (URL https; vacía: la de la portada o la de otro idioma)
                    <Input
                      name={`image:${locale}`}
                      type="url"
                      maxLength={500}
                      placeholder="https://…"
                      defaultValue={destination.content[locale]?.image ?? ''}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    Descripción
                    <Textarea
                      name={`body:${locale}`}
                      rows={8}
                      maxLength={4000}
                      defaultValue={destination.content[locale]?.body ?? ''}
                    />
                  </label>
                </div>
              ))}
            </div>
            <div className="mt-4">
              <SubmitButton>Guardar</SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
