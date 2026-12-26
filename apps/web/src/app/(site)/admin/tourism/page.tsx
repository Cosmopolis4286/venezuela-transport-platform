import {
  LOCALES,
  TOURISM_KIND_LABELS,
  TOURISM_KINDS,
  type TourismItem,
  type TourismKind,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Turismo' };

const STATES = { published: 'Publicadas', draft: 'Borradores' } as const;

/** Tourism offers shown on the public site (ADR-117). */
export default async function TourismAdminPage({ searchParams }: PageProps<'/admin/tourism'>) {
  await requirePlatformPermission('site.manage');
  const params = await searchParams;
  const kind: TourismKind | '' = TOURISM_KINDS.find((k) => k === params.kind) ?? '';
  const state = params.state === 'published' || params.state === 'draft' ? params.state : '';
  const all = await apiFetch<TourismItem[]>('/admin/tourism');
  const items = all.filter(
    (item) =>
      (!kind || item.kind === kind) &&
      (!state || (state === 'published' ? item.published : !item.published)),
  );
  const href = (change: Record<string, string>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ kind, state, ...change })) {
      if (value) next.set(key, value);
    }
    const text = next.toString();
    return `/admin/tourism${text ? `?${text}` : ''}`;
  };
  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`;
  // Languages that fall back to Spanish because the offer has no title in them.
  const missing = (item: TourismItem) =>
    LOCALES.filter((locale) => locale !== 'es' && !item.content[locale]?.title);
  const untranslated = all.filter((item) => item.published && missing(item).length > 0).length;
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">Turismo</h1>
          <Button asChild>
            <Link href="/admin/tourism/new">Nueva oferta</Link>
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Paquetes, experiencias y establecimientos de la página de turismo. Solo las publicadas se
          ven en la web; la gente pregunta por WhatsApp.
        </p>
      </div>
      <PortalStats>
        <PortalStat label="Ofertas" value={all.length} href="/admin/tourism" />
        <PortalStat
          label="Publicadas"
          value={all.filter((item) => item.published).length}
          href={href({ state: 'published', kind: '' })}
        />
        <PortalStat
          label="Borradores"
          value={all.filter((item) => !item.published).length}
          href={href({ state: 'draft', kind: '' })}
        />
        <PortalStat
          label="Publicadas sin traducir"
          value={untranslated}
          tone={untranslated ? 'warning' : 'default'}
          note={untranslated ? 'Se ven en español en inglés y portugués' : undefined}
        />
      </PortalStats>
      <nav aria-label="Filtrar" className="flex flex-wrap gap-2">
        <Link
          href={href({ kind: '' })}
          className={chip(!kind)}
          aria-current={kind ? undefined : 'page'}
        >
          Todas
        </Link>
        {TOURISM_KINDS.map((k) => (
          <Link key={k} href={href({ kind: k })} className={chip(kind === k)}>
            {TOURISM_KIND_LABELS[k]}
          </Link>
        ))}
        {state ? (
          <Link href={href({ state: '' })} className={chip(true)}>
            {STATES[state]} ×
          </Link>
        ) : null}
      </nav>
      {items.length === 0 ? (
        <p className="text-muted-foreground">
          {all.length ? 'No hay ofertas con ese filtro.' : 'Todavía no hay ofertas.'}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <Link key={item.id} href={`/admin/tourism/${item.id}`}>
            <Card className="transition-colors hover:bg-muted/50">
              <CardContent className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <span className="font-medium">{item.content.es?.title ?? item.slug}</span>
                <Badge variant="secondary">{TOURISM_KIND_LABELS[item.kind]}</Badge>
                <span className="text-muted-foreground">
                  {item.city}, {item.state}
                  {item.priceFrom ? ` · desde US$ ${item.priceFrom}` : ''}
                </span>
                {item.featured ? <Badge>Destacada</Badge> : null}
                <Badge variant={item.published ? 'default' : 'secondary'}>
                  {item.published ? 'Publicada' : 'Borrador'}
                </Badge>
                {item.published && missing(item).length ? (
                  <Badge variant="warning">Sin {missing(item).join(' ni ')}</Badge>
                ) : null}
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
