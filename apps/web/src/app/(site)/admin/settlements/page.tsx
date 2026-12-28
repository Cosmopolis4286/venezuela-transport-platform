import {
  DRIVER_DEBT_LIMIT,
  DRIVER_PAYOUT_MINIMUM,
  formatPaymentAmount,
  INDEPENDENT_COMMISSION_NOTICE_DAYS,
  ORGANIZATION_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYOUT_METHOD_LABELS,
  type AdminCollectionRequest,
  type AdminSettlementSummary,
  type DriverDebtReportForReview,
  type IndependentCommission,
  type EmptySeatsSettings,
  type PayoutApprovalSettings,
  type ReconciliationReport,
  RECONCILIATION_CHECK_LABELS,
  type PendingDriverPayout,
  type ScheduledSetting,
  type SettlementPolicy,
  earlyRideFeePercent,
  RIDE_EARLY_FEE_MINUTES,
} from '@vtp/shared-types';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { describeRefundTiers, RefundTierFields } from '@/components/portal/refund-policy';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Suspense } from 'react';
import { LoadingBlock } from '@/components/ui/loading-block';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { formatDate } from '@/lib/labels';
import {
  decideCollectionRequest,
  markPayoutSent,
  reviewDebtReport,
  runDriverPayouts,
  setIndependentCommission,
  setEmptySeats,
  setPayoutApproval,
  setPlatformPolicy,
} from './actions';
import { ScheduleForm, ScheduledList } from './scheduled-settings';

export default async function AdminSettlementsPage() {
  await requirePlatformPermission('finance.manage');
  const [
    summaries,
    policy,
    commission,
    scheduled,
    pending,
    debtReports,
    collectionRequests,
    approval,
    emptySeats,
  ] = await Promise.all([
    apiFetch<AdminSettlementSummary[]>('/admin/settlements'),
    apiFetch<SettlementPolicy>('/admin/settlement-policy'),
    apiFetch<IndependentCommission>('/admin/independent-commission'),
    apiFetch<ScheduledSetting[]>('/admin/scheduled-settings'),
    apiFetch<PendingDriverPayout[]>('/admin/driver-payouts/pending'),
    apiFetch<DriverDebtReportForReview[]>('/admin/driver-debt-reports'),
    apiFetch<AdminCollectionRequest[]>('/admin/collection-requests'),
    apiFetch<PayoutApprovalSettings>('/admin/payout-approval'),
    apiFetch<EmptySeatsSettings>('/admin/empty-seats'),
  ]);
  const pct = (rate: string) => `${rate.replace('.', ',')} %`;
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Liquidaciones</PageTitle>
        <p className="text-sm text-muted-foreground">
          Lo que la plataforma le debe a cada empresa por los boletos pagados (la tarifa completa;
          el cargo por servicio que paga el pasajero es de la plataforma). Abre una empresa para
          fijar su cargo o registrar un pago.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          label="Pagos a conductores por hacer"
          value={pending.length}
          tone={pending.length ? 'warning' : 'default'}
        />
        <PortalStat
          label="Pagos de deuda por revisar"
          value={debtReports.length}
          tone={debtReports.length ? 'warning' : 'default'}
        />
        <PortalStat
          label="Empresas que piden cobrar solas"
          value={collectionRequests.length}
          tone={collectionRequests.length ? 'warning' : 'default'}
        />
        <PortalStat label="Empresas" value={summaries.length} />
      </PortalStats>
      {collectionRequests.length ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>
                Empresas que piden cobrar con sus cuentas · {collectionRequests.length}
              </CardTitle>
              <CardDescription>
                Si apruebas, los pasajeros de esa empresa le pagan a ella en sus cuentas; la empresa
                verifica los pagos, hace los reembolsos y le paga a la plataforma el cargo por
                servicio. Puedes volver al cobro por VTP desde la ficha de la empresa.
              </CardDescription>
            </div>
            <ul className="flex flex-col divide-y">
              {collectionRequests.map((request) => (
                <li key={request.id} className="flex flex-col gap-2 py-3">
                  <p className="text-sm">
                    <Link
                      href={`/admin/settlements/${request.organization.id}`}
                      className="font-medium underline"
                    >
                      {request.organization.name}
                    </Link>{' '}
                    · pide {request.requestedBy} el {formatDate(request.createdAt)} ·{' '}
                    {request.activeAccounts} cuenta(s) activa(s)
                  </p>
                  <p className="text-sm text-muted-foreground">«{request.note}»</p>
                  <ActionForm action={decideCollectionRequest} hidden={{ requestId: request.id }}>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        name="note"
                        maxLength={300}
                        placeholder="Nota o motivo (obligatorio para rechazar)"
                        className="max-w-sm"
                      />
                      <SubmitButton
                        confirm="La empresa empezará a cobrar con sus propias cuentas en lugar de la plataforma."
                        confirmTitle="¿Aprobar el cobro propio?"
                        confirmLabel="Sí, aprobar"
                        name="decision"
                        value="approve"
                        size="sm"
                      >
                        Aprobar
                      </SubmitButton>
                      <SubmitButton
                        confirm="Se rechaza la solicitud de cobrar con sus cuentas y se avisa a la empresa con tu nota."
                        confirmTitle="¿Rechazar la solicitud?"
                        confirmLabel="Sí, rechazar"
                        name="decision"
                        value="reject"
                        size="sm"
                        variant="outline"
                      >
                        Rechazar
                      </SubmitButton>
                    </div>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Conductores independientes</CardTitle>
            <CardDescription>
              Comisión de VTP por cada viaje de la línea de independientes (ADR-045): hoy{' '}
              {pct(commission.rate)}
              {commission.next
                ? `; desde el ${formatDate(commission.next.from)}, ${pct(commission.next.rate)}`
                : ''}
              . Una subida rige {INDEPENDENT_COMMISSION_NOTICE_DAYS} días después de anunciarla y se
              les avisa a los conductores; una baja, desde ahora. En los viajes en efectivo la
              comisión queda como deuda del conductor (con más de{' '}
              {formatPaymentAmount(DRIVER_DEBT_LIMIT.USD, 'USD')} o{' '}
              {formatPaymentAmount(DRIVER_DEBT_LIMIT.VES, 'VES')} no puede conectarse); lo que pague
              se registra en la liquidación de su línea. Cada lunes se crean los pagos a quienes se
              les debe desde {formatPaymentAmount(DRIVER_PAYOUT_MINIMUM.USD, 'USD')} o{' '}
              {formatPaymentAmount(DRIVER_PAYOUT_MINIMUM.VES, 'VES')} y registraron su cuenta.
            </CardDescription>
          </div>
          <ActionForm action={setIndependentCommission}>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Comisión (%)" htmlFor="independentRate">
                <Input
                  id="independentRate"
                  name="rate"
                  inputMode="decimal"
                  className="w-32"
                  required
                  defaultValue={commission.next?.rate ?? commission.rate}
                />
              </Field>
              <Field
                label="Motivo (opcional)"
                htmlFor="independentReason"
                hint="Queda en el historial"
              >
                <Input
                  id="independentReason"
                  name="reason"
                  minLength={3}
                  maxLength={300}
                  className="w-full max-w-md"
                />
              </Field>
              <SubmitButton>Guardar comisión</SubmitButton>
            </div>
          </ActionForm>
          <div className="flex flex-col gap-2">
            <p className="font-medium">Pagos de comisiones reportados · {debtReports.length}</p>
            {debtReports.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ningún conductor reportó pagos.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {debtReports.map((report) => (
                  <li key={report.id} className="flex flex-col gap-2 py-3">
                    <p className="text-sm">
                      <span className="font-medium tabular-nums">
                        {formatPaymentAmount(report.amount, report.currency)}
                      </span>{' '}
                      de {report.driver.name} ({report.line}) por{' '}
                      {PAYMENT_METHOD_LABELS[report.method]} · operación {report.reference} · debe{' '}
                      {formatPaymentAmount(report.owed, report.currency)} ·{' '}
                      {formatDate(report.createdAt)}
                      {report.hasReceipt ? (
                        <>
                          {' · '}
                          <a
                            href={`/admin/settlements/receipts/${report.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="underline"
                          >
                            Ver comprobante
                          </a>
                        </>
                      ) : (
                        ' · sin comprobante'
                      )}
                    </p>
                    <ActionForm action={reviewDebtReport} hidden={{ reportId: report.id }}>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          name="reason"
                          minLength={3}
                          maxLength={300}
                          placeholder="Motivo (para rechazar)"
                          className="max-w-xs"
                        />
                        <SubmitButton
                          confirm="Se registra que el pago llegó y se descuenta de la deuda del conductor."
                          confirmTitle="¿Confirmar que llegó el pago?"
                          confirmLabel="Sí, confirmar"
                          name="decision"
                          value="confirm"
                          size="sm"
                        >
                          Llegó: confirmar
                        </SubmitButton>
                        <SubmitButton
                          confirm="Se rechaza el reporte de pago y el conductor recibe el motivo."
                          confirmTitle="¿Rechazar el reporte?"
                          confirmLabel="Sí, rechazar"
                          name="decision"
                          value="reject"
                          size="sm"
                          variant="outline"
                        >
                          Rechazar
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">Pagos semanales por transferir · {pending.length}</p>
              <ActionForm action={runDriverPayouts}>
                <SubmitButton size="sm" variant="outline">
                  Generar los pagos de esta semana
                </SubmitButton>
              </ActionForm>
            </div>
            {pending.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay pagos pendientes.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {pending.map((payout) => (
                  <li key={payout.id} className="flex flex-col gap-2 py-3">
                    <p className="text-sm">
                      <span className="font-medium tabular-nums">
                        {formatPaymentAmount(
                          (Number(payout.amount) - Number(payout.advanceDeduction)).toFixed(2),
                          payout.currency,
                        )}
                      </span>{' '}
                      {Number(payout.advanceDeduction) > 0
                        ? `(${formatPaymentAmount(payout.amount, payout.currency)} menos ${formatPaymentAmount(payout.advanceDeduction, payout.currency)} para su adelanto) `
                        : ''}
                      a {payout.driver?.name ?? '—'} ({payout.line}) ·{' '}
                      {payout.account
                        ? `${PAYOUT_METHOD_LABELS[payout.account.method]} ${payout.account.bank} ${payout.account.account} · ${payout.account.holderId} ${payout.account.holderName}`
                        : 'sin cuenta registrada'}{' '}
                      · {formatDate(payout.createdAt)}
                    </p>
                    <ActionForm action={markPayoutSent} hidden={{ payoutId: payout.id }}>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          name="reference"
                          required
                          maxLength={100}
                          placeholder="Referencia de la transferencia"
                          className="max-w-xs"
                        />
                        <SubmitButton size="sm">Marcar como enviado</SubmitButton>
                      </div>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>

      <Suspense fallback={<LoadingBlock />}>
        <ReconciliationCard />
      </Suspense>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Segunda aprobación de pagos</CardTitle>
            <CardDescription>
              Un pago a una empresa de este monto o más lo debe aprobar otra persona de finanzas
              (quien lo registró no puede). Anular un pago siempre necesita una segunda persona.
              Mientras tanto el pago ya descuenta del saldo. Los pagos semanales automáticos a
              conductores no pasan por aquí.
            </CardDescription>
          </div>
          {approval.financePeople < 2 ? (
            <p className="rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 p-3 text-sm text-amber-900 dark:text-amber-300">
              Hoy solo hay {approval.financePeople} persona(s) de finanzas activa(s), así que esa
              misma persona puede aprobar. Se anota en la auditoría. Agrega a otra persona para que
              el control funcione.
            </p>
          ) : null}
          <ActionForm action={setPayoutApproval}>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Desde (US$)" htmlFor="thresholdUsd">
                <Input
                  id="thresholdUsd"
                  name="thresholdUsd"
                  inputMode="decimal"
                  required
                  defaultValue={approval.thresholdUsd}
                  className="w-32"
                />
              </Field>
              <Field label="Desde (Bs.)" htmlFor="thresholdVes">
                <Input
                  id="thresholdVes"
                  name="thresholdVes"
                  inputMode="decimal"
                  required
                  defaultValue={approval.thresholdVes}
                  className="w-40"
                />
              </Field>
              <Field label="Aprobadores (además de quien lo registra)" htmlFor="approvalsRequired">
                <Input
                  id="approvalsRequired"
                  name="approvalsRequired"
                  type="number"
                  min={1}
                  max={3}
                  required
                  defaultValue={approval.approvalsRequired}
                  className="w-24"
                />
              </Field>
              <SubmitButton>Guardar</SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Puestos vacíos pagados</CardTitle>
            <CardDescription>
              Precio de cada puesto vacío que un pasajero paga para salir ya o viajar solo, como
              porcentaje de la tarifa (de 50 a 100). Solo aplica a los horarios de la línea de la
              plataforma que lo permiten; cada horario puede fijar su propio porcentaje. El cargo
              por servicio se calcula sobre el total. Los cambios valen desde ahora.
            </CardDescription>
          </div>
          <ActionForm action={setEmptySeats}>
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Precio de un puesto vacío (%)" htmlFor="percent">
                <Input
                  id="percent"
                  name="percent"
                  type="number"
                  min={50}
                  max={100}
                  required
                  defaultValue={emptySeats.percent}
                  className="w-28"
                />
              </Field>
              <SubmitButton>Guardar</SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Política general</CardTitle>
            <CardDescription>
              Para las empresas sin política propia. Hoy: cargo por servicio{' '}
              {policy.commissionRate.replace('.', ',')} % · reembolso{' '}
              {describeRefundTiers(policy.refundTiers)}; en rutas suburbanas,{' '}
              {describeRefundTiers(policy.suburbanRefundTiers)}; taxis y motos por tramo: cancelar
              es gratis {policy.rideCancellation.freeMinutes} min después de que una línea lo toma,
              luego cuesta el {earlyRideFeePercent(policy.rideCancellation.feePercent)} % de la
              tarifa durante {RIDE_EARLY_FEE_MINUTES} min y el {policy.rideCancellation.feePercent}{' '}
              % después. Los cambios se aplican desde ahora.
            </CardDescription>
          </div>
          <Link href="/admin/settlements/history?scope=platform" className="text-sm underline">
            Ver historial de cambios
          </Link>
          <ActionForm action={setPlatformPolicy}>
            <Field
              label="Cargo por servicio (%)"
              htmlFor="commissionRate"
              hint="Lo paga el pasajero además de la tarifa"
            >
              <Input
                id="commissionRate"
                name="commissionRate"
                inputMode="decimal"
                className="w-32"
                required
                defaultValue={policy.commissionRate}
              />
            </Field>
            <p className="text-sm font-medium">Reembolso en rutas entre ciudades</p>
            <RefundTierFields tiers={policy.refundTiers} />
            <p className="text-sm font-medium">
              Reembolso en rutas suburbanas (todas las empresas)
            </p>
            <RefundTierFields tiers={policy.suburbanRefundTiers} prefix="suburban" />
            <p className="text-sm font-medium">Cancelación de taxis y motos por tramo</p>
            <p className="text-sm text-muted-foreground">
              Gratis durante unos minutos después de que una línea toma el viaje (y hasta 30 min
              antes de un viaje programado), y también si el conductor no lo recoge en 20 min. Si
              no, el pasajero paga una tasa en su próximo viaje, para la línea que salió a buscarlo.
            </p>
            <div className="flex flex-wrap gap-3">
              <Field label="Minutos sin costo" htmlFor="freeMinutes">
                <Input
                  id="freeMinutes"
                  name="freeMinutes"
                  type="number"
                  min={0}
                  max={60}
                  className="w-32"
                  required
                  defaultValue={policy.rideCancellation.freeMinutes}
                />
              </Field>
              <Field label="Tasa (% de la tarifa)" htmlFor="feePercent">
                <Input
                  id="feePercent"
                  name="feePercent"
                  type="number"
                  min={0}
                  max={100}
                  className="w-32"
                  required
                  defaultValue={policy.rideCancellation.feePercent}
                />
              </Field>
            </div>
            <Field label="Motivo (opcional)" htmlFor="platformReason" hint="Queda en el historial">
              <Input
                id="platformReason"
                name="reason"
                minLength={3}
                maxLength={300}
                className="w-full max-w-md"
              />
            </Field>
            <div>
              <SubmitButton variant="outline">Guardar política general</SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Cambios programados · {scheduled.length}</CardTitle>
            <CardDescription>
              Una comisión o unos tramos de reembolso que empiezan a regir solos en una fecha, para
              avisar con tiempo a las empresas. Las reservas ya pagadas conservan su comisión. Para
              una empresa en particular, prográmalo en su página.
            </CardDescription>
          </div>
          <ScheduledList items={scheduled} />
          <ScheduleForm tiers={policy.refundTiers} suburbanTiers={policy.suburbanRefundTiers} />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Empresas · {summaries.length}</CardTitle>
          <CardDescription>
            Las empresas de autobuses activas, y cualquier otra con ventas o pagos registrados.
          </CardDescription>
          {summaries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay empresas activas.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {summaries.map((s) => {
                const owed = s.balances.filter((b) => b.balance !== '0.00');
                return (
                  <li
                    key={s.organization.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{s.organization.name}</span>
                        <Badge variant="secondary">
                          {ORGANIZATION_TYPE_LABELS[s.organization.type]}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Comisión {s.commissionRate.replace('.', ',')} %
                        {s.commissionOverride ? ' (acordada)' : ' (por defecto)'} · Por pagar:{' '}
                        {owed.length
                          ? owed.map((b) => formatPaymentAmount(b.balance, b.currency)).join(' + ')
                          : 'nada'}
                      </p>
                    </div>
                    <Button asChild size="sm" variant={owed.length ? 'default' : 'outline'}>
                      <Link href={`/admin/settlements/${s.organization.id}`}>Abrir</Link>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/**
 * Compares the money records; the API scans every payment and earning for it, so it loads on its own
 * and the rest of the page does not wait for it.
 */
async function ReconciliationCard() {
  const report = await apiFetch<ReconciliationReport>('/admin/reconciliation');
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Conciliación</CardTitle>
          <CardDescription>
            Cada día el sistema cruza los pagos confirmados con las ganancias de las empresas y
            revisa las aprobaciones atrasadas (los pagos, de los últimos 30 días). Si algo no
            cuadra, avisa por correo a finanzas (una vez por cada diferencia nueva). Solo mira: no
            cambia ningún saldo.
          </CardDescription>
        </div>
        {report.findings.length === 0 ? (
          <p className="text-sm">Todo cuadra ahora mismo.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {report.findings.map((finding) => (
              <li key={finding.check} className="flex flex-col gap-1">
                <span className="font-medium">
                  {RECONCILIATION_CHECK_LABELS[finding.check]}: {finding.count}
                </span>
                <span className="break-all text-muted-foreground">
                  Ejemplos: {finding.examples.join(', ')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
