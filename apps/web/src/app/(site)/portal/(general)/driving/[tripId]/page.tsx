import {
  BOOKING_STATUS_LABELS,
  localTime,
  longDate,
  minorBoardingNotice,
  networkClock,
  type DriverManifest,
} from '@vtp/shared-types';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { CrumbLabel } from '@/components/layout/crumb';
import { PageTitle } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { ApiError, apiFetch } from '@/lib/server/api';
import { requireDriver } from '@/lib/server/portal-access';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata = { title: 'Pasajeros de la salida' };

/** `/portal/driving/<tripId>`: who boards and alights where on one of the driver's departures. */
export default function DrivingManifestPage({ params }: PageProps<'/portal/driving/[tripId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Manifest params={params} />
    </Suspense>
  );
}

async function Manifest({ params }: { params: Promise<{ tripId: string }> }) {
  await requireDriver();
  const { tripId } = await params;
  let manifest: DriverManifest;
  try {
    manifest = await apiFetch<DriverManifest>(
      `/me/driving/${encodeURIComponent(tripId)}/passengers`,
    );
  } catch (error) {
    if (error instanceof ApiError && [400, 403, 404].includes(error.status)) notFound();
    throw error;
  }
  return (
    <>
      <Link href="/portal/driving" className="text-sm text-muted-foreground hover:underline">
        ← Mis salidas
      </Link>
      <CrumbLabel label={`${manifest.from.name} → ${manifest.to.name}`} />
      <PageTitle>
        {manifest.from.name} → {manifest.to.name}
      </PageTitle>
      <Card>
        <CardContent className="flex flex-col gap-1 p-4 text-sm">
          <p>
            {longDate(manifest.departsAt, 'es')}, {localTime(manifest.departsAt)} ·{' '}
            {manifest.organization.tradeName ?? manifest.organization.legalName}
          </p>
          <p className="text-muted-foreground">
            {manifest.vehicle ? `Vehículo ${manifest.vehicle.plate}` : 'Sin vehículo asignado'}
          </p>
        </CardContent>
      </Card>
      <DataTable
        caption="Pasajeros de la salida"
        rows={manifest.passengers}
        rowKey={(p) => `${p.seatNumber}-${p.firstName}-${p.lastName}`}
        empty="Aún no hay pasajeros."
        columns={[
          { key: 'seat', header: 'Puesto', primary: true, cell: (p) => p.seatNumber },
          {
            key: 'name',
            header: 'Pasajero',
            cell: (p) => (
              <>
                {p.firstName} {p.lastName}
                {p.minor ? (
                  <Badge
                    variant="warning"
                    className="ml-2"
                    title={minorBoardingNotice(p.minorAuthorized)}
                  >
                    Menor
                  </Badge>
                ) : null}
              </>
            ),
          },
          { key: 'from', header: 'Sube en', hideBelow: 'sm', cell: (p) => p.from.name },
          { key: 'to', header: 'Baja en', hideBelow: 'sm', cell: (p) => p.to.name },
          {
            key: 'pickup',
            header: 'Recogida',
            hideBelow: 'md',
            cell: (p) => p.pickup?.reference ?? 'En la parada',
          },
          {
            key: 'status',
            header: 'Estado',
            cell: (p) =>
              p.boardedAt ? (
                <Badge variant="success">Abordó {networkClock(p.boardedAt)}</Badge>
              ) : (
                <Badge variant="outline">{BOOKING_STATUS_LABELS[p.bookingStatus]}</Badge>
              ),
          },
        ]}
      />
    </>
  );
}
