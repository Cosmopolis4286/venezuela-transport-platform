import { formatMoney, longDate } from '@vtp/shared-types';
import type { TripPack, TripPackStatus } from '@vtp/shared-types';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/loading-block';
import { ApiError, apiRequest } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Mi paquete de viajes' };

const STATUS: Record<TripPackStatus, string> = {
  pending_payment: 'Esperando el pago',
  active: 'Activo',
  exhausted: 'Sin viajes',
  expired: 'Vencido',
  cancelled: 'Cancelado',
};

/** What it means for the passenger, by status. */
const NEXT: Record<TripPackStatus, string> = {
  pending_payment: 'Cuando se confirme tu pago activaremos el paquete.',
  active: 'Úsalo al reservar un viaje de este tramo: se descuenta solo.',
  exhausted: 'Ya usaste todos los viajes de este paquete.',
  expired: 'El paquete venció y los viajes sin usar se perdieron.',
  cancelled: 'Este paquete se canceló sin pagarse.',
};

/** `/portal/trip-packs/<id>`: where a trip pack notice from the bell leads. */
export default function PortalTripPackPage({ params }: PageProps<'/portal/trip-packs/[packId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Pack params={params} />
    </Suspense>
  );
}

async function Pack({ params }: { params: Promise<{ packId: string }> }) {
  const { packId } = await params;
  let pack: TripPack;
  try {
    pack = await apiRequest<TripPack>(`/me/trip-packs/${encodeURIComponent(packId)}`);
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) notFound();
    throw error;
  }
  const [from, to] = pack.stops;
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <Link
        href="/portal"
        className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Volver al portal
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <PageTitle>Mi paquete de viajes</PageTitle>
        <Badge>{STATUS[pack.status]}</Badge>
      </div>
      <Alert variant={pack.status === 'active' ? 'default' : 'destructive'}>
        {NEXT[pack.status]}
      </Alert>
      <Card>
        <CardContent className="flex flex-col gap-3 p-6">
          <CardTitle>
            {from.name} ↔ {to.name}
          </CardTitle>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Item label="Código">{pack.code}</Item>
            <Item label="Viajes">
              {pack.remaining} de {pack.trips}
            </Item>
            <Item label="Precio">{formatMoney(pack.price, pack.currency)}</Item>
            {pack.expiresAt ? (
              <Item label="Vence">{longDate(pack.expiresAt, 'es')}</Item>
            ) : (
              <Item label="Validez">{pack.validityDays} días desde que se activa</Item>
            )}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
