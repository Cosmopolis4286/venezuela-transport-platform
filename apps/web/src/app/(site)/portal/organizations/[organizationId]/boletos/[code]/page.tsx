import { formatMoney, localTime, longDate, type Booking } from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PrintButton } from '@/components/portal/print-button';
import { LoadingBlock } from '@/components/ui/loading-block';
import { qrSvg } from '@/lib/qr-svg';
import { apiFetch } from '@/lib/server/api';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { maskDocument } from '@/lib/ticket';

export default function CounterTicketsPage({
  params,
  searchParams,
}: PageProps<'/portal/organizations/[organizationId]/boletos/[code]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <CounterTickets params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * The tickets of a paid booking laid out for a thermal (POS) printer: one narrow slip per
 * passenger, black on white, cut between slips. `?w=58` for 58 mm paper; 80 mm by default.
 * Opening it is audited by the API (ADR-266).
 */
async function CounterTickets({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string; code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { organizationId, code } = await params;
  const { w } = await searchParams;
  await requireOrganizationPermission(organizationId, 'bookings.view');
  const width = w === '58' ? 58 : 80;
  const booking = await apiFetch<Booking>(
    `/organizations/${encodeURIComponent(organizationId)}/bookings/${encodeURIComponent(code)}/print`,
    { method: 'POST' },
  );
  const operator = booking.operator.tradeName ?? booking.operator.legalName;
  const open = booking.trip.headwayMinutes !== null;
  const slips = booking.passengers.filter((p) => p.ticket);
  return (
    <>
      {/* The paper is as wide as the roll and as long as the slip; the panel does not print. */}
      <style>{`@media print { @page { size: ${width}mm auto; margin: 2mm; } body { background: #fff; } }`}</style>
      <div className="flex flex-col gap-3 print:hidden">
        <Link
          href={`/portal/organizations/${organizationId}/trips/${booking.trip.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← Lista de pasajeros
        </Link>
        <h1 className="text-2xl font-semibold">Boletos {booking.code}</h1>
        <p className="text-sm text-muted-foreground">
          Impresora térmica de {width} mm.{' '}
          <Link href={`?w=${width === 80 ? 58 : 80}`} className="underline">
            Cambiar a {width === 80 ? '58' : '80'} mm
          </Link>
          . En el diálogo de impresión elige tu impresora, tamaño del papel «{width} mm», márgenes
          ninguno y desactiva encabezados y pies de página. Cada impresión queda registrada.
        </p>
        <PrintButton label="Imprimir boletos" />
      </div>
      <div className="flex flex-col items-center gap-6 print:gap-0">
        {slips.map((person) => {
          const qr = qrSvg(person.ticket!.qr, 2);
          return (
            <article
              key={person.seatNumber}
              style={{ width: `${width}mm` }}
              className="break-after-page bg-white p-2 font-mono text-[11px] leading-tight text-black shadow print:shadow-none"
            >
              <p className="text-center text-sm font-bold uppercase">{operator}</p>
              <p className="text-center">{booking.route.name}</p>
              <hr className="my-1 border-dashed border-black" />
              <p className="text-center text-base font-bold tabular-nums">
                {localTime(booking.trip.departsAt)}
              </p>
              <p className="text-center first-letter:uppercase">
                {longDate(booking.trip.departsAt)}
              </p>
              <p className="mt-1">
                <b>De:</b> {booking.from.name}, {booking.from.city}
              </p>
              <p>
                <b>A:</b> {booking.to.name}, {booking.to.city}
              </p>
              <hr className="my-1 border-dashed border-black" />
              <p>
                <b>{open ? 'Boleto N°' : 'Puesto'}:</b>{' '}
                <span className="text-base font-bold">{person.seatNumber}</span>
              </p>
              <p>
                <b>Pasajero:</b> {person.firstName} {person.lastName}
              </p>
              <p>
                <b>Doc:</b> {maskDocument(person.documentType, person.documentNumber)}
              </p>
              <p>
                <b>Monto:</b> {formatMoney(person.fare, booking.total.currency)}
              </p>
              <p>
                <b>Reserva:</b> {booking.code}
              </p>
              <svg
                viewBox={`0 0 ${qr.size} ${qr.size}`}
                className="mx-auto my-2 h-32 w-32 bg-white"
                shapeRendering="crispEdges"
                role="img"
                aria-label={`QR del boleto ${person.seatNumber}`}
              >
                <path d={qr.path} fill="#000" />
              </svg>
              {person.ticket!.pin ? (
                <p className="text-center">
                  PIN: <b className="text-base tracking-widest">{person.ticket!.pin}</b>
                </p>
              ) : null}
              <p className="mt-1 text-center text-[10px]">
                Presenta este boleto al abordar. Solo vale para esta salida.
              </p>
            </article>
          );
        })}
      </div>
    </>
  );
}
