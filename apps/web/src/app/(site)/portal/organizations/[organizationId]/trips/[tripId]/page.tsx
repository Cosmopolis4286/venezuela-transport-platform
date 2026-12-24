import {
  BOOKING_STATUS_LABELS,
  SERVICE_CLASS_LABELS,
  longDate,
  networkClock,
  type OrganizationMembershipSummary,
  type TripManifest,
  minorBoardingNotice,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { DataTable } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { assignmentText, statusVariant } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function ManifestPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/trips/[tripId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Manifest params={params} />
    </Suspense>
  );
}

async function Manifest({
  params,
}: {
  params: Promise<{ organizationId: string; tripId: string }>;
}) {
  const { organizationId, tripId } = await params;
  await requireOrganizationPermission(organizationId, 'bookings.view');
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization }, manifest] = await Promise.all([
    apiFetch<OrganizationMembershipSummary>(base),
    apiFetch<TripManifest>(`${base}/trips/${encodeURIComponent(tripId)}/manifest`),
  ]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}/trips?date=${manifest.serviceDate}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Viajes del {longDate(manifest.serviceDate)}
        </Link>
        <h1 className="text-2xl font-semibold tabular-nums">
          {manifest.departureTime} · {manifest.route.name}
        </h1>
        <p className="text-sm text-muted-foreground first-letter:uppercase">
          {longDate(manifest.serviceDate)} · {SERVICE_CLASS_LABELS[manifest.serviceClass]} ·{' '}
          {manifest.soldSeats} vendidos · {manifest.heldSeats} apartados · capacidad{' '}
          {manifest.capacity}
        </p>
        <p className="text-sm text-muted-foreground">{assignmentText(manifest)}</p>
        {manifest.emptySeatsPaid > 0 ? (
          <p className="text-sm font-medium text-teal">
            Un pasajero pagó {manifest.emptySeatsPaid} puesto(s) vacío(s): el carro puede salir ya.
            Esos puestos no llevan boleto ni aparecen en la lista.
          </p>
        ) : null}
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Lista de pasajeros ({manifest.passengers.length})</CardTitle>
            <CardDescription>
              Datos personales: úsalos solo para el abordaje. Las reservas apartadas aún no están
              pagadas; el abordaje se marca al escanear el boleto.
            </CardDescription>
          </div>
          {manifest.passengers.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no hay pasajeros.</p>
          ) : (
            <DataTable
              caption="Pasajeros del viaje"
              rows={manifest.passengers}
              rowKey={(p) => `${p.bookingCode}:${p.seatNumber}`}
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
                {
                  key: 'doc',
                  header: 'Documento',
                  hideBelow: 'md',
                  cell: (p) => `${p.documentType}-${p.documentNumber}`,
                },
                {
                  key: 'leg',
                  header: 'Tramo',
                  hideBelow: 'sm',
                  cell: (p) => `${p.from.city} → ${p.to.city}`,
                },
                {
                  key: 'booking',
                  header: 'Reserva',
                  cell: (p) => (
                    <>
                      <span className="mr-2 font-mono text-xs">{p.bookingCode}</span>
                      <Badge
                        variant={statusVariant(p.bookingStatus === 'held' ? 'pending' : 'active')}
                      >
                        {BOOKING_STATUS_LABELS[p.bookingStatus]}
                      </Badge>
                    </>
                  ),
                },
                {
                  key: 'boarded',
                  header: 'Abordaje',
                  cell: (p) => (p.boardedAt ? `Abordó ${networkClock(p.boardedAt)}` : '—'),
                },
              ]}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}
