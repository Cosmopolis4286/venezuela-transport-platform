import { TOURISM_KIND_LABELS, type TourismItem } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Turismo' };

/** Tourism offers shown on the public site (ADR-116). */
export default async function TourismAdminPage() {
  await requirePlatformPermission('site.manage');
  const items = await apiFetch<TourismItem[]>('/admin/tourism');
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
      {items.length === 0 ? <p className="text-muted-foreground">Todavía no hay ofertas.</p> : null}
      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <Link key={item.id} href={`/admin/tourism/${item.id}`}>
            <Card className="transition-colors hover:bg-muted/50">
              <CardContent className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <span className="font-medium">{item.content.es?.title ?? item.slug}</span>
                <Badge variant="secondary">{TOURISM_KIND_LABELS[item.kind]}</Badge>
                <span className="text-muted-foreground">
                  {item.city}, {item.state}
                </span>
                {item.featured ? <Badge>Destacada</Badge> : null}
                <Badge variant={item.published ? 'default' : 'secondary'}>
                  {item.published ? 'Publicada' : 'Borrador'}
                </Badge>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
