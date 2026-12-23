import {
  HELP_AUDIENCES,
  HELP_AUDIENCE_LABELS,
  HELP_KINDS,
  HELP_KIND_LABELS,
  LOCALES,
  type AdminHelpEntry,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { deleteHelpEntry, loadHelpDefaults, saveHelpEntry } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Centro de ayuda' };

const LOCALE_NAMES = { es: 'Español', en: 'English', 'pt-BR': 'Português' } as const;

export default function AdminHelpPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Editor />
    </Suspense>
  );
}

/** The fields of one entry; with `entry` it edits it, without it adds a new one. */
function EntryForm({ entry }: { entry?: AdminHelpEntry }) {
  return (
    <ActionForm action={saveHelpEntry} resetOnSuccess={!entry}>
      {entry ? <input type="hidden" name="id" value={entry.id} /> : null}
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs">
          Tipo
          <Select name="kind" defaultValue={entry?.kind ?? 'faq'}>
            {HELP_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {HELP_KIND_LABELS[kind]}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Fecha (solo novedades, AAAA-MM o AAAA-MM-DD)
          <Input name="date" maxLength={10} defaultValue={entry?.date ?? ''} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="published" defaultChecked={entry?.published ?? true} />
          Publicada
        </label>
      </div>
      <fieldset className="mt-3 flex flex-wrap gap-4 text-sm">
        <legend className="mb-1 text-xs">Quién la ve</legend>
        {HELP_AUDIENCES.map((audience) => (
          <label key={audience} className="flex items-center gap-2">
            <input
              type="checkbox"
              name={`audience:${audience}`}
              defaultChecked={entry ? entry.audiences.includes(audience) : audience === 'passenger'}
            />
            {HELP_AUDIENCE_LABELS[audience]}
          </label>
        ))}
      </fieldset>
      <div className="mt-3 grid gap-4 lg:grid-cols-3">
        {LOCALES.map((locale) => (
          <div key={locale} className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              {LOCALE_NAMES[locale]}
              {locale === 'es' ? ' (obligatorio)' : ' (si falta, se muestra en español)'}
            </p>
            <Input
              name={`title:${locale}`}
              maxLength={200}
              placeholder="Título o pregunta"
              defaultValue={entry?.content[locale]?.title ?? ''}
            />
            <Textarea
              name={`body:${locale}`}
              rows={6}
              maxLength={2000}
              placeholder="Respuesta. En una guía, un paso por línea."
              defaultValue={entry?.content[locale]?.body ?? ''}
            />
          </div>
        ))}
      </div>
      <div className="mt-3">
        <SubmitButton>{entry ? 'Guardar' : 'Crear entrada'}</SubmitButton>
      </div>
    </ActionForm>
  );
}

async function Editor() {
  await requirePlatformPermission('site.manage');
  const entries = await apiFetch<AdminHelpEntry[]>('/admin/help');
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Centro de ayuda</PageTitle>
        <p className="text-sm text-muted-foreground">
          Preguntas, guías y novedades que ven las empresas (portal), los conductores y los
          pasajeros (apps). Mientras no guardes ninguna entrada se muestra el contenido base; al
          crear la primera, solo se muestra lo que haya aquí.
        </p>
      </div>
      {entries.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Empezar desde el contenido base</CardTitle>
            <p className="text-sm text-muted-foreground">
              Copia las preguntas y guías actuales para editarlas una por una.
            </p>
            <ActionForm action={loadHelpDefaults}>
              <SubmitButton>Cargar contenido base</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="p-6">
          <CardTitle>Nueva entrada</CardTitle>
          <div className="mt-3">
            <EntryForm />
          </div>
        </CardContent>
      </Card>
      {entries.map((entry) => (
        <Card key={entry.id}>
          <CardContent className="p-6">
            <details>
              <summary className="cursor-pointer font-medium">
                {HELP_KIND_LABELS[entry.kind]} · {entry.content.es?.title ?? '(sin título)'}
                {entry.published ? '' : ' · borrador'}
              </summary>
              <div className="mt-4 flex flex-col gap-3">
                <EntryForm entry={entry} />
                <ActionForm action={deleteHelpEntry}>
                  <input type="hidden" name="id" value={entry.id} />
                  <SubmitButton variant="outline">Eliminar</SubmitButton>
                </ActionForm>
              </div>
            </details>
          </CardContent>
        </Card>
      ))}
    </>
  );
}
