import { todayInVenezuela, type TripSummary } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { LoadingBlock } from '@/components/ui/loading-block';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { TicketScanner } from './ticket-scanner';

export const metadata: Metadata = { title: 'Validar boletos' };

export default function ValidateTicketsPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/validar'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <ValidateTickets params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Boarding from the browser, on a computer or a phone: the camera reads the QR, or the person types
 * the booking code and seat, or the PIN the passenger says. The result and the rules are the API's
 * (the same as the Transportistas app); this page only carries the request.
 */
async function ValidateTickets({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId } = await params;
  const { tripId } = await searchParams;
  await requireOrganizationPermission(organizationId, 'tickets.validate');
  // The PIN belongs to one departure. Drivers may not list the day's trips; then only the
  // departure they came from (the link on a trip) is offered.
  const trips = await apiFetch<TripSummary[]>(
    `/organizations/${encodeURIComponent(organizationId)}/trips?date=${todayInVenezuela()}`,
  ).catch(() => [] as TripSummary[]);
  const options = trips
    .filter((trip) => !trip.cancellation && !trip.arrivedAt)
    .map((trip) => ({
      id: trip.id,
      label: `${trip.departureTime.slice(0, 5)} · ${trip.route.name}`,
    }));
  const selected = typeof tripId === 'string' ? tripId : '';
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organizationId}/trips`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Salidas y pasajeros
        </Link>
        <PageTitle>Validar boletos</PageTitle>
        <p className="text-sm text-muted-foreground">
          Cada boleto válido marca al pasajero como abordado; un segundo intento dice que ya se usó.
          En el teléfono la cámara pide permiso la primera vez. Sin señal, usa la app de
          transportistas.
        </p>
      </div>
      <TicketScanner organizationId={organizationId} trips={options} tripId={selected} />
    </>
  );
}
