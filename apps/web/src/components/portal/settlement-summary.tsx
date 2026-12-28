import { TriangleAlert, Wallet } from 'lucide-react';
import Link from 'next/link';
import {
  formatPaymentAmount,
  PAYOUT_METHOD_LABELS,
  type DriverBalance,
  type OrganizationSettlement,
  type PartnerEarnings,
  type Payout,
  SALE_METHOD_LABELS,
  type SettlementEntry,
  earlyRideFeePercent,
  RIDE_EARLY_FEE_MINUTES,
} from '@vtp/shared-types';
import { DataTable } from '@/components/ui/data-table';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { Badge } from '@/components/ui/badge';
import { describeRefundTiers } from '@/components/portal/refund-policy';
import { formatDate } from '@/lib/labels';

const percent = (rate: string) => `${rate.replace('.', ',')} %`;

/** A positive balance is owed to the operator; a negative one, by the operator to the platform. */
function balanceText(balance: string, currency: Parameters<typeof formatPaymentAmount>[1]) {
  return balance.startsWith('-')
    ? `Debe ${formatPaymentAmount(balance.slice(1), currency)}`
    : formatPaymentAmount(balance, currency);
}

/** Balance per currency: fares, commission, payouts and what is still owed. */
export function SettlementBalances({
  settlement,
  onDemand = false,
}: {
  settlement: OrganizationSettlement;
  /** A taxi or motorcycle line: explain the late-cancellation fee. */
  onDemand?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Cargo por servicio de la plataforma: <strong>{percent(settlement.commissionRate)}</strong>
        {settlement.commissionOverride ? ' (acordado con la empresa)' : ' (por defecto)'}, que paga
        el pasajero además de la tarifa: la empresa recibe su tarifa completa. Se aplica a las
        reservas hechas desde que se fija.
      </p>
      <p className="text-sm text-muted-foreground">
        Reembolso si el pasajero cancela: {describeRefundTiers(settlement.refundTiers)}
        {settlement.refundTiersOverride ? ' (acordado con la empresa)' : ' (por defecto)'}; en rutas
        suburbanas, {describeRefundTiers(settlement.suburbanRefundTiers)}. Se aplican a la tarifa y,
        en la misma proporción, al cargo por servicio (lo asume la plataforma, no la empresa). Si la
        empresa cancela la salida, el pasajero recibe todo y la empresa asume el cargo por servicio.
      </p>
      <p className="text-sm text-muted-foreground">
        {settlement.paymentCollection === 'operator'
          ? 'Cobros: la empresa recibe los pagos en sus propias cuentas (tarifa y cargo por servicio), los verifica, hace sus reembolsos y le paga a la plataforma el cargo por servicio.'
          : 'Cobros: la plataforma recibe los pagos de los pasajeros y le paga a la empresa lo que gana.'}
      </p>
      {onDemand ? (
        <p className="text-sm text-muted-foreground">
          Taxis y motos por tramo: si el pasajero cancela más de{' '}
          {settlement.rideCancellation.freeMinutes} min después de que la línea tomó el viaje, debe
          una tasa del {earlyRideFeePercent(settlement.rideCancellation.feePercent)} % de la tarifa
          durante {RIDE_EARLY_FEE_MINUTES} min y del {settlement.rideCancellation.feePercent} %
          después (salvo que el conductor no lo haya recogido en 20 min). La cobra en efectivo el
          conductor de su próximo viaje; si es de otra línea, se la descontamos a esa y se la
          pagamos a la que salió a buscarlo, menos la comisión.
        </p>
      ) : null}
      {settlement.acceptsTripPacks ? (
        <p className="text-sm text-muted-foreground">
          Acepta paquetes de viajes: por cada viaje usado gana su tarifa normal del tramo, menos la
          comisión, aunque la plataforma cobró el paquete.
        </p>
      ) : null}
      {settlement.balances.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay reservas pagadas.</p>
      ) : (
        <div className="flex flex-col gap-4 overflow-x-auto">
          <PortalStats>
            {settlement.balances.map((b) => (
              <PortalStat
                key={b.currency}
                icon={b.balance.startsWith('-') ? TriangleAlert : Wallet}
                tint={b.balance.startsWith('-') ? 'amber' : 'green'}
                label={`Saldo ${b.currency}`}
                value={balanceText(b.balance, b.currency)}
                note={`Para la empresa: ${formatPaymentAmount(b.earned, b.currency)}`}
                tone={b.balance.startsWith('-') ? 'warning' : 'default'}
              />
            ))}
          </PortalStats>
          <DataTable
            caption="Saldo por moneda"
            rows={settlement.balances}
            rowKey={(b) => b.currency}
            columns={[
              { key: 'currency', header: 'Moneda', primary: true, cell: (b) => b.currency },
              {
                key: 'gross',
                header: 'Pagado por pasajeros',
                align: 'right',
                cell: (b) => formatPaymentAmount(b.gross, b.currency),
              },
              {
                key: 'commission',
                header: 'Cargo por servicio',
                align: 'right',
                cell: (b) => formatPaymentAmount(b.commission, b.currency),
              },
              {
                key: 'earned',
                header: 'Para la empresa',
                align: 'right',
                cell: (b) => formatPaymentAmount(b.earned, b.currency),
              },
              {
                key: 'collected',
                header: 'Cobrado por la empresa',
                align: 'right',
                cell: (b) => formatPaymentAmount(b.collected, b.currency),
              },
              {
                key: 'paidOut',
                header: 'Pagado a la empresa',
                align: 'right',
                cell: (b) => formatPaymentAmount(b.paidOut, b.currency),
              },
              {
                key: 'received',
                header: 'Pagado por la empresa',
                align: 'right',
                cell: (b) => formatPaymentAmount(b.received, b.currency),
              },
              {
                key: 'balance',
                header: 'Saldo',
                align: 'right',
                cell: (b) => <strong>{balanceText(b.balance, b.currency)}</strong>,
              },
            ]}
          />
          <p className="pt-2 text-xs text-muted-foreground">
            Saldo = para la empresa − cobrado por la empresa − pagado a la empresa + pagado por la
            empresa. «Debe» es lo que la empresa le debe a la plataforma (el cargo por servicio que
            cobró).
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Fares of routes paid to drivers (ADR-030), per driver and currency. `pay` renders the admin's
 * payout form for one row (platform staff only).
 */
export function DriverBalances({
  drivers,
  pay,
}: {
  drivers: DriverBalance[];
  pay?: (row: DriverBalance) => React.ReactNode;
}) {
  if (drivers.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Ninguna ruta le paga a sus conductores todavía (se elige en cada ruta: las urbanas y
        suburbanas les pagan por defecto).
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y">
      {drivers.map((row) => (
        <li
          key={`${row.driver?.id ?? 'none'}:${row.currency}`}
          className="flex flex-col gap-2 py-3 text-sm"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-medium">
              {row.driver ? row.driver.name : 'Viajes sin conductor asignado'}
            </span>
            <span className="tabular-nums">
              Ganado {formatPaymentAmount(row.earned, row.currency)} · pagado{' '}
              {formatPaymentAmount(
                (Number(row.paidOut) - Number(row.pending)).toFixed(2),
                row.currency,
              )}
              {row.pending !== '0.00'
                ? ` (+ ${formatPaymentAmount(row.pending, row.currency)} en camino)`
                : ''}{' '}
              · saldo <strong>{formatPaymentAmount(row.balance, row.currency)}</strong>
            </span>
          </div>
          {row.driver ? (
            <p className="text-muted-foreground">
              {row.payoutAccount
                ? `Cobra por ${PAYOUT_METHOD_LABELS[row.payoutAccount.method]}: ${row.payoutAccount.bank} · ${row.payoutAccount.account} · ${row.payoutAccount.holderId} · ${row.payoutAccount.holderName}`
                : 'Aún no indicó dónde cobrar (lo hace en la app de transportistas).'}
            </p>
          ) : (
            <p className="text-muted-foreground">
              Se le pagan al conductor que el despacho asigne a cada viaje.
            </p>
          )}
          {row.driver && pay && Number(row.balance) > 0 ? pay(row) : null}
        </li>
      ))}
    </ul>
  );
}

/** Paid bookings of a month, newest first. */
export function SettlementEntries({
  entries,
  page = 1,
  newerHref,
  olderHref,
}: {
  entries: SettlementEntry[];
  /** Which page of the month this is (1 is the newest) and the links to its neighbours, if any. */
  page?: number;
  newerHref?: string;
  olderHref?: string;
}) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">No hay reservas pagadas en este mes.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <DataTable
        caption="Reservas pagadas del mes"
        rows={entries}
        rowKey={(e) => e.id}
        columns={[
          { key: 'paid', header: 'Pagada', cell: (e) => formatDate(e.createdAt) },
          {
            key: 'booking',
            header: 'Reserva',
            primary: true,
            cell: (e) => (
              <>
                {e.bookingCode}
                {e.kind === 'cancellation' ? (
                  <span className="text-muted-foreground"> · cancelada</span>
                ) : null}
                {e.kind === 'ride_cancellation_fee' ? (
                  <span className="text-muted-foreground"> · tasa de cancelación</span>
                ) : null}
                {e.kind === 'ride_driver_penalty' ? (
                  <span className="text-muted-foreground"> · tasa por liberar un viaje</span>
                ) : null}
                {e.collectedBy === 'operator' ? (
                  <span className="text-muted-foreground"> · cobró la empresa</span>
                ) : null}
              </>
            ),
          },
          {
            key: 'route',
            header: 'Ruta y fecha',
            hideBelow: 'sm',
            cell: (e) => `${e.route.name} · ${formatDate(`${e.serviceDate}T12:00:00-04:00`)}`,
          },
          {
            key: 'method',
            header: 'Medio de pago',
            hideBelow: 'lg',
            cell: (e) => (e.paymentMethod ? SALE_METHOD_LABELS[e.paymentMethod] : '—'),
          },
          {
            key: 'seats',
            header: 'Puestos',
            align: 'right',
            hideBelow: 'md',
            cell: (e) => e.seats,
          },
          {
            key: 'gross',
            header: 'Pagado',
            align: 'right',
            cell: (e) => (
              <>
                {formatPaymentAmount(e.gross, e.currency)}
                {e.vesPerUsd ? (
                  <span className="block text-xs text-muted-foreground">
                    tasa BCV {Number(e.vesPerUsd).toFixed(2)}
                  </span>
                ) : null}
              </>
            ),
          },
          {
            key: 'commission',
            header: 'Cargo por servicio',
            align: 'right',
            hideBelow: 'md',
            cell: (e) =>
              `${formatPaymentAmount(e.commission, e.currency)} (${percent(e.commissionRate)})`,
          },
          {
            key: 'earned',
            header: 'Para la empresa',
            align: 'right',
            cell: (e) => formatPaymentAmount(e.earned, e.currency),
          },
        ]}
      />
      {newerHref || olderHref ? (
        <nav
          aria-label="Páginas de movimientos del mes"
          className="flex flex-wrap items-center justify-between gap-2 text-sm"
        >
          {newerHref ? (
            <Link href={newerHref} className="font-medium text-primary hover:underline">
              ← Más recientes
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">Página {page}</span>
          {olderHref ? (
            <Link href={olderHref} className="font-medium text-primary hover:underline">
              Más antiguas →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}

/** The month's earnings per partner who owns units of the line (ADR-209). */
export function PartnerSplit({ partners }: { partners: PartnerEarnings[] }) {
  return (
    <DataTable
      caption="Reparto del mes por socio"
      rows={partners}
      rowKey={(p) => `${p.partnerName ?? ''}|${p.currency}`}
      columns={[
        {
          key: 'partner',
          header: 'Socio',
          primary: true,
          cell: (p) => p.partnerName ?? 'Sin socio (unidades de la empresa)',
        },
        {
          key: 'plates',
          header: 'Unidades',
          hideBelow: 'md',
          cell: (p) => (p.plates.length ? p.plates.join(', ') : '—'),
        },
        { key: 'seats', header: 'Puestos', align: 'right', hideBelow: 'sm', cell: (p) => p.seats },
        {
          key: 'gross',
          header: 'Pagado',
          align: 'right',
          hideBelow: 'md',
          cell: (p) => formatPaymentAmount(p.gross, p.currency),
        },
        {
          key: 'earned',
          header: 'Para el socio',
          align: 'right',
          cell: (p) => formatPaymentAmount(p.earned, p.currency),
        },
      ]}
    />
  );
}

/** One payout line; `children` holds staff-only controls (void). */
export function PayoutLine({
  payout,
  staff = false,
  children,
}: {
  payout: Payout;
  /** Platform staff also see the second-approval state (ADR-211). */
  staff?: boolean;
  children?: React.ReactNode;
}) {
  const waiting = !payout.voidedAt && payout.approval.needed > payout.approval.approvedBy;
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`font-medium tabular-nums ${payout.voidedAt ? 'text-muted-foreground line-through' : ''}`}
        >
          {formatPaymentAmount(payout.amount, payout.currency)}
        </span>
        <span className="text-sm text-muted-foreground">
          {payout.direction === 'from_operator'
            ? payout.driver
              ? `Del conductor ${payout.driver.name} a la plataforma (comisiones) · `
              : 'De la empresa a la plataforma · '
            : payout.driver
              ? `Al conductor ${payout.driver.name} · `
              : ''}
          {PAYOUT_METHOD_LABELS[payout.method]}
          {payout.reference ? ` · ref. ${payout.reference}` : ''} · {formatDate(payout.createdAt)}
        </span>
        {payout.automatic ? <Badge variant="outline">Pago semanal</Badge> : null}
        {payout.status === 'pending' && !payout.voidedAt ? (
          <Badge variant="warning">Pendiente de transferir</Badge>
        ) : null}
        {payout.voidedAt ? <Badge variant="secondary">Anulado</Badge> : null}
        {staff && waiting ? (
          <Badge variant="warning">
            Falta aprobación ({payout.approval.approvedBy} de {payout.approval.needed})
          </Badge>
        ) : null}
        {staff && payout.voidRequest ? (
          <Badge variant="warning">Anulación por aprobar</Badge>
        ) : null}
      </div>
      {payout.note ? <p className="text-sm">{payout.note}</p> : null}
      {payout.voidReason ? (
        <p className="text-sm text-muted-foreground">Motivo de la anulación: {payout.voidReason}</p>
      ) : null}
      {staff && payout.voidRequest ? (
        <p className="text-sm text-muted-foreground">
          Piden anularlo: {payout.voidRequest.reason} ({payout.voidRequest.approvedBy} de{' '}
          {payout.voidRequest.needed} aprobaciones)
        </p>
      ) : null}
      {children}
    </li>
  );
}
