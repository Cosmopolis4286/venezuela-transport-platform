import {
  HELP_AUDIENCES,
  HELP_AUDIENCE_LABELS,
  LOCALES,
  type HelpAudience,
  type HelpEntryState,
  type HelpPreviewEntry,
  type Locale,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { HelpBrowser } from '@/components/portal/help-browser';
import { HelpNewsList } from '@/components/portal/help-news-list';
import { Badge } from '@/components/ui/badge';
import { LoadingBlock } from '@/components/ui/loading-block';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Vista previa de la ayuda' };

const LOCALE_NAMES = { es: 'Español', en: 'English', 'pt-BR': 'Português' } as const;

export default function HelpPreviewPage({ searchParams }: PageProps<'/admin/help/preview'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Preview searchParams={searchParams} />
    </Suspense>
  );
}

/** The help of one audience as it will look, with drafts and scheduled entries marked (ADR-249). */
async function Preview({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformPermission('site.manage');
  const query = await searchParams;
  const audience: HelpAudience = HELP_AUDIENCES.find((a) => a === query.audience) ?? 'passenger';
  const locale: Locale = LOCALES.find((l) => l === query.locale) ?? 'es';
  const entries = await apiFetch<HelpPreviewEntry[]>(
    `/admin/help/preview?audience=${audience}&locale=${locale}`,
  );
  const item = (entry: HelpPreviewEntry) => ({
    id: entry.id,
    title: entry.title,
    body: entry.body,
    date: entry.date,
  });
  const state = new Map(entries.map((entry) => [entry.id, entry]));
  const mark = (id: string) => {
    const entry = state.get(id);
    return entry && entry.state !== 'live' ? <StateBadge entry={entry} /> : null;
  };
  const hidden = entries.filter((entry) => entry.state !== 'live').length;
  const href = (changes: { audience?: HelpAudience; locale?: Locale }) =>
    `/admin/help/preview?audience=${changes.audience ?? audience}&locale=${changes.locale ?? locale}`;
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Vista previa de la ayuda</PageTitle>
        <p className="text-sm text-muted-foreground">
          Así ve la ayuda cada grupo. Lo que aún no es público (borradores y programadas) sale
          marcado: la gente no lo ve todavía.
        </p>
      </div>
      <nav className="flex flex-wrap gap-2" aria-label="Quién la ve">
        {HELP_AUDIENCES.map((a) => (
          <Chip key={a} href={href({ audience: a })} active={a === audience}>
            {HELP_AUDIENCE_LABELS[a]}
          </Chip>
        ))}
      </nav>
      <nav className="flex flex-wrap gap-2" aria-label="Idioma">
        {LOCALES.map((l) => (
          <Chip key={l} href={href({ locale: l })} active={l === locale}>
            {LOCALE_NAMES[l]}
          </Chip>
        ))}
      </nav>
      {hidden > 0 ? (
        <p className="text-sm">
          {hidden} {hidden === 1 ? 'entrada' : 'entradas'} todavía no {hidden === 1 ? 'es' : 'son'}{' '}
          {hidden === 1 ? 'pública' : 'públicas'}.
        </p>
      ) : null}
      <div className="flex flex-col gap-6 rounded-xl border bg-muted/30 p-4">
        <HelpBrowser
          faq={entries.filter((e) => e.kind === 'faq').map(item)}
          guides={entries.filter((e) => e.kind === 'guide').map(item)}
        />
        <HelpNewsList
          items={entries.filter((e) => e.kind === 'news').map(item)}
          badge={(entry) => mark(entry.id)}
        />
      </div>
      <Link href="/admin/help" className="text-sm font-medium text-primary hover:underline">
        ← Volver al centro de ayuda
      </Link>
    </>
  );
}

function StateBadge({ entry }: { entry: HelpPreviewEntry }) {
  const label: Record<Exclude<HelpEntryState, 'live'>, string> = {
    draft: 'Borrador',
    scheduled: entry.publishAt ? `Programada · ${formatDateTime(entry.publishAt)}` : 'Programada',
  };
  return <Badge variant="warning">{label[entry.state as 'draft' | 'scheduled']}</Badge>;
}

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`rounded-full border px-3 py-1 text-sm ${active ? 'border-primary bg-primary/10 font-medium' : 'hover:bg-accent'}`}
    >
      {children}
    </Link>
  );
}
