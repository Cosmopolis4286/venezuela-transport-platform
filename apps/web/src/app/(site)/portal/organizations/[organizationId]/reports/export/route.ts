import {
  isValidDayRange,
  MAX_REPORT_DAYS,
  type OccupancyReport,
  type PunctualityReport,
  SALE_METHOD_LABELS,
  TRANSPORT_MODE_LABELS,
  type SalesReport,
} from '@vtp/shared-types';
import { toCsv } from '@/lib/csv';
import { ApiError, apiRequest } from '@/lib/server/api';

/**
 * CSV of a report (`?kind=sales|occupancy|punctuality&from=&to=`). The API checks the caller's permission;
 * this handler only turns its JSON into a spreadsheet.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<'/portal/organizations/[organizationId]/reports/export'>,
) {
  const { organizationId } = await params;
  const url = new URL(request.url);
  const kind = url.searchParams.get('kind');
  const from = url.searchParams.get('from') ?? '';
  const to = url.searchParams.get('to') ?? '';
  if (
    (kind !== 'sales' && kind !== 'occupancy' && kind !== 'punctuality') ||
    !isValidDayRange(from, to, MAX_REPORT_DAYS)
  ) {
    return new Response('Solicitud inválida', { status: 400 });
  }
  const path = `/organizations/${encodeURIComponent(organizationId)}/reports/${kind}?from=${from}&to=${to}`;
  let csv: string;
  try {
    if (kind === 'sales') {
      const report = await apiRequest<SalesReport>(path);
      csv = toCsv([
        [
          'Ruta',
          'Moneda',
          'Reservas',
          'Puestos',
          'Vendido',
          'Comisión',
          'Para la empresa',
          'Canceladas',
          'Devuelto',
          'Puestos con paquete',
        ],
        ...report.byRoute.map((r) => [
          r.route.name,
          r.currency,
          r.bookings,
          r.seats,
          Number(r.gross),
          Number(r.commission),
          Number(r.earned),
          r.cancellations,
          Number(r.refunded),
          r.packSeats,
        ]),
        // How each sale was paid (ADR-194), and the whole range valued in USD and VES.
        ...report.byMethod.map((m) => [
          `Medio de pago: ${m.method ? SALE_METHOD_LABELS[m.method] : 'Sin dato'}`,
          m.currency,
          m.count,
          0,
          Number(m.gross),
          0,
          0,
          0,
          0,
          0,
        ]),
        [
          'Total equivalente en USD (tasa BCV de cada venta)',
          'USD',
          0,
          0,
          Number(report.reference.usd.gross),
          Number(report.reference.usd.commission),
          Number(report.reference.usd.earned),
          0,
          0,
          0,
        ],
        [
          'Total equivalente en VES (tasa BCV de cada venta)',
          'VES',
          0,
          0,
          Number(report.reference.ves.gross),
          Number(report.reference.ves.commission),
          Number(report.reference.ves.earned),
          0,
          0,
          0,
        ],
        // Rides asked for through the platform and paid in cash to the driver (ADR-194).
        ...report.rideCash.totals.map((t) => [
          `${TRANSPORT_MODE_LABELS[t.mode]} (efectivo)`,
          t.currency,
          t.rides,
          t.passengers,
          Number(t.amount),
          0,
          Number(t.amount),
          0,
          0,
          0,
        ]),
        // Cash paid to drivers (ADR-033): passengers in "Puestos", no commission.
        ...report.cash.byRoute.map((r) => [
          `${r.route.name} (efectivo)`,
          r.currency,
          0,
          r.passengers,
          Number(r.amount),
          0,
          Number(r.amount),
          0,
          0,
          0,
        ]),
      ]);
    } else if (kind === 'punctuality') {
      const report = await apiRequest<PunctualityReport>(path);
      const complaints = new Map(report.complaints.map((c) => [c.route.id, c.total]));
      const deviations = new Map(report.deviations.map((d) => [d.route.id, d.trips]));
      csv = toCsv([
        [
          'Ruta',
          'Parada',
          'Salidas o marcas',
          'Puntuales',
          'Retraso promedio (min)',
          'Peor retraso (min)',
          'Reportes de pasajeros',
          'Viajes con posible desvío',
        ],
        ...report.routes.flatMap((r) => [
          [
            r.route.name,
            'Salida',
            r.departures,
            r.onTime,
            r.avgDelayMinutes,
            r.worstDelayMinutes,
            complaints.get(r.route.id) ?? 0,
            deviations.get(r.route.id) ?? 0,
          ],
          ...r.stops.map((stop) => [
            r.route.name,
            stop.stop.name,
            stop.measured,
            stop.onTime,
            stop.avgDelayMinutes,
            stop.worstDelayMinutes,
            null,
            null,
          ]),
        ]),
        // Routes with passenger reports but no marked departure still show up.
        ...report.complaints
          .filter((c) => !report.routes.some((r) => r.route.id === c.route.id))
          .map((c) => [
            c.route.name,
            'Salida',
            0,
            0,
            null,
            null,
            c.total,
            deviations.get(c.route.id) ?? 0,
          ]),
        // Routes with deviations but no marked departure and no passenger reports.
        ...report.deviations
          .filter(
            (d) =>
              !report.routes.some((r) => r.route.id === d.route.id) &&
              !report.complaints.some((c) => c.route.id === d.route.id),
          )
          .map((d) => [d.route.name, 'Salida', 0, 0, null, null, 0, d.trips]),
      ]);
    } else {
      const report = await apiRequest<OccupancyReport>(path);
      csv = toCsv([
        ['Fecha', 'Hora', 'Ruta', 'Capacidad', 'Vendidos', 'Abordaron', 'Ocupación %'],
        ...report.departures.map((d) => [
          d.serviceDate,
          d.departsAt.slice(11, 16),
          d.route.name,
          d.capacity,
          d.soldSeats,
          d.boardedSeats,
          d.occupancy,
        ]),
      ]);
    }
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 502;
    return new Response(status === 404 ? 'No encontrado' : 'No autorizado', {
      status: status === 404 ? 404 : status === 400 ? 400 : 403,
    });
  }
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="vtp-${kind === 'sales' ? 'ventas' : kind === 'punctuality' ? 'puntualidad' : 'ocupacion'}-${from}-a-${to}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
