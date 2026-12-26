import {
  HELP_AUDIENCES,
  HELP_AUDIENCE_LABELS,
  HELP_KINDS,
  HELP_KIND_LABELS,
  LOCALES,
  todayInVenezuela,
  type HelpKind,
  type AdminHelpEntry,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { newsDateLabel, sortNews } from '@/lib/help-news';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { deleteHelpEntry, loadHelpDefaults, saveHelpEntry } from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Centro de ayuda' };

/** An instant as the value of a datetime-local field in Venezuelan time (UTC-4). */
const caracasLocal = (iso: string) =>
  new Date(Date.parse(iso) - 4 * 3_600_000).toISOString().slice(0, 16);

const LOCALE_NAMES = { es: 'Español', en: 'English', 'pt-BR': 'Português' } as const;

export default function AdminHelpPage({ searchParams }: PageProps<'/admin/help'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Editor searchParams={searchParams} />
    </Suspense>
  );
}

/** The fields of one entry; with `entry` it edits it, without it adds a new one. */
function EntryForm({ entry, kind }: { entry?: AdminHelpEntry; kind?: HelpKind }) {
  return (
    <ActionForm action={saveHelpEntry} resetOnSuccess={!entry}>
      {entry ? <input type="hidden" name="id" value={entry.id} /> : null}
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs">
          Tipo
          <Select name="kind" defaultValue={entry?.kind ?? kind ?? 'faq'}>
            {HELP_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {HELP_KIND_LABELS[kind]}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          Fecha (solo novedades, AAAA-MM o AAAA-MM-DD)
          <Input
            name="date"
            maxLength={10}
            defaultValue={entry?.date ?? (kind === 'news' ? todayInVenezuela() : '')}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="published" defaultChecked={entry?.published ?? true} />
          Publicada
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs">
          Programar para (hora de Venezuela; vacío: al publicar)
          <Input
            name="publishAt"
            type="datetime-local"
            defaultValue={entry?.publishAt ? caracasLocal(entry.publishAt) : ''}
          />
        </label>
        {(entry?.kind ?? kind) === 'news' ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="notify" defaultChecked={entry?.notify ?? false} />
            Avisar en la campana cuando se publique (una sola vez)
          </label>
        ) : null}
      </div>
      {entry?.notifiedAt ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Ya se avisó el {formatDateTime(entry.notifiedAt)}; no se repite al editarla.
        </p>
      ) : null}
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

async function Editor({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformPermission('site.manage');
  const raw = (await searchParams).kind;
  const kind = HELP_KINDS.find((k) => k === raw);
  const all = await apiFetch<AdminHelpEntry[]>('/admin/help');
  const entries = kind ? all.filter((entry) => entry.kind === kind) : all;
  // News read newest first, like the people who read them.
  const shown = kind === 'news' ? sortNews(entries) : entries;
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
      <PortalStats>
        <PortalStat label="Entradas" value={all.length} />
        <PortalStat
          label="Publicadas"
          value={all.filter((entry) => entry.state === 'live').length}
        />
        <PortalStat
          label="Borradores"
          value={all.filter((entry) => entry.state === 'draft').length}
          tone={all.some((entry) => entry.state === 'draft') ? 'warning' : 'default'}
        />
        <PortalStat
          label="Programadas"
          value={all.filter((entry) => entry.state === 'scheduled').length}
        />
      </PortalStats>
      <p className="text-sm">
        <span className="text-muted-foreground">Vista previa como: </span>
        {HELP_AUDIENCES.map((audience, i) => (
          <span key={audience}>
            {i > 0 ? ' · ' : ''}
            <Link
              href={`/admin/help/preview?audience=${audience}`}
              className="font-medium text-primary hover:underline"
            >
              {HELP_AUDIENCE_LABELS[audience]}
            </Link>
          </span>
        ))}
      </p>
      <nav className="flex flex-wrap gap-2" aria-label="Tipo de entrada">
        {[['', 'Todas'] as const, ...HELP_KINDS.map((k) => [k, HELP_KIND_LABELS[k]] as const)].map(
          ([key, label]) => (
            <Link
              key={key || 'all'}
              href={key ? `/admin/help?kind=${key}` : '/admin/help'}
              aria-current={(kind ?? '') === key ? 'page' : undefined}
              className={`rounded-full border px-3 py-1 text-sm ${(kind ?? '') === key ? 'border-primary bg-primary/10 font-medium' : 'hover:bg-accent'}`}
            >
              {label}
              {key ? ` (${all.filter((entry) => entry.kind === key).length})` : ` (${all.length})`}
            </Link>
          ),
        )}
      </nav>
      {all.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Empezar desde el contenido base</CardTitle>
            <p className="text-sm text-muted-foreground">
              Copia las preguntas y guías actuales para editarlas una por una.
            </p>
            <ActionForm action={loadHelpDefaults}>
              <SubmitButton
                confirm="Se copian las preguntas y guías actuales como entradas editables. Desde ese momento el centro de ayuda muestra solo lo que haya aquí."
                confirmTitle="¿Cargar el contenido base?"
                confirmLabel="Sí, cargar"
              >
                Cargar contenido base
              </SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="p-6">
          <CardTitle>{kind === 'news' ? 'Nueva novedad' : 'Nueva entrada'}</CardTitle>
          {kind === 'news' ? (
            <p className="mt-1 text-sm text-muted-foreground">
              Se muestra primero a quienes la ven, con la etiqueta «Nuevo» durante dos semanas.
              Elige a quién va dirigida y escribe al menos el texto en español.
            </p>
          ) : null}
          <div className="mt-3">
            <EntryForm kind={kind} />
          </div>
        </CardContent>
      </Card>
      {shown.length === 0 && kind ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No hay entradas de este tipo.
        </p>
      ) : null}
      {shown.map((entry) => (
        <Card key={entry.id}>
          <CardContent className="p-6">
            <details>
              <summary className="cursor-pointer font-medium">
                {HELP_KIND_LABELS[entry.kind]} · {entry.content.es?.title ?? '(sin título)'}
                {entry.date ? ` · ${newsDateLabel(entry.date)}` : ''}
                {entry.state === 'scheduled' && entry.publishAt
                  ? ` · programada (${formatDateTime(entry.publishAt)})`
                  : entry.state === 'draft'
                    ? ' · borrador'
                    : ''}
              </summary>
              <div className="mt-4 flex flex-col gap-3">
                <EntryForm entry={entry} />
                <ActionForm action={deleteHelpEntry}>
                  <input type="hidden" name="id" value={entry.id} />
                  <SubmitButton
                    confirm="Se elimina esta entrada del centro de ayuda para todos."
                    confirmTitle="¿Eliminar la entrada?"
                    confirmLabel="Sí, eliminar"
                    variant="outline"
                  >
                    Eliminar
                  </SubmitButton>
                </ActionForm>
              </div>
            </details>
          </CardContent>
        </Card>
      ))}
    </>
  );
}
