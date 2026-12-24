import { TOURISM_KIND_LABELS, type TourismItem } from '@vtp/shared-types';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { apiRequest } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';

/** `/portal/organizations/<id>/tourism`: the operator's own offers (ADR-261). */
export default async function OperatorTourismPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/tourism'>) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'organization.manage');
  const items = await apiRequest<TourismItem[]>(`/organizations/${organizationId}/tourism`);
  const base = `/portal/organizations/${organizationId}/tourism`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Mis ofertas</h1>
          <p className="text-sm text-muted-foreground">
            Cada oferta nueva la revisa la plataforma antes de mostrarse en la web. Con salidas y
            cupos, la gente reserva y paga; tú ves quién viene y tu saldo en Finanzas.
          </p>
        </div>
        <Button asChild>
          <Link href={`${base}/new`}>Nueva oferta</Link>
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          Todavía no tienes ofertas. Crea la primera con sus fotos, qué incluye y su precio.
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        {items.map((item) => (
          <Link key={item.id} href={`${base}/${item.id}`}>
            <Card className="transition-colors hover:bg-muted/50">
              <CardContent className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <span className="font-medium">{item.content.es?.title ?? item.slug}</span>
                <Badge variant="secondary">{TOURISM_KIND_LABELS[item.kind]}</Badge>
                <span className="text-muted-foreground">
                  {item.city}, {item.state}
                </span>
                <Badge variant={item.published ? 'default' : 'secondary'}>
                  {item.published ? 'Publicada' : 'En revisión'}
                </Badge>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
