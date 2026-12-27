import {
  ADVANCE_STATUS_LABELS,
  formatPaymentAmount,
  PAYOUT_METHOD_LABELS,
  PAYOUT_METHODS,
  type AdminAdvance,
  type AdminAdvances,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { markAdvanceSent, reviewAdvance, reviewAdvancePayment } from './actions';

export const metadata: Metadata = { title: 'Adelantos a conductores' };

const money = (amount: string) => formatPaymentAmount(amount, 'USD');

function Who({ advance }: { advance: AdminAdvance }) {
  return (
    <p className="text-sm">
      <span className="font-medium tabular-nums">{money(advance.amount)}</span> ·{' '}
      {advance.driver.name}
      {advance.driver.phone ? ` (${advance.driver.phone})` : ''} · {advance.line} · nivel{' '}
      {advance.levelName} · {formatDate(advance.createdAt)}
      {advance.note ? ` · «${advance.note}»` : ''}
    </p>
  );
}

/**
 * Advances with a discount for independent drivers (ADR-311). Finance reviews each request,
 * transfers the money by hand and records the reference; what is owed is repaid by a share of the
 * weekly payouts and by payments the driver reports. Hidden from the menu's reach while the
 * financing switch of the levels is off (the list is then simply empty).
 */
export default async function AdvancesPage() {
  await requirePlatformPermission('finance.manage');
  const data = await apiFetch<AdminAdvances>('/admin/advances');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Adelantos a conductores</PageTitle>
        <p className="text-sm text-muted-foreground">
          Un conductor de un nivel con financiamiento pide un adelanto hasta el límite de su nivel.
          Tú lo revisas, lo apruebas, transfieres el dinero y anotas la referencia. Se devuelve con
          una parte de cada pago semanal y, si no alcanza, con pagos que el conductor reporta y tú
          confirmas. El límite por nivel y la parte del pago semanal se configuran en Niveles de
          conductores.
        </p>
      </div>
      <PortalStats>
        <PortalStat
          label="Por revisar"
          value={data.requested.length}
          tone={data.requested.length ? 'warning' : 'default'}
        />
        <PortalStat
          label="Por transferir"
          value={data.approved.length}
          tone={data.approved.length ? 'warning' : 'default'}
        />
        <PortalStat label="Por cobrar" value={money(data.totals.outstanding)} />
        <PortalStat label="Entregado este mes" value={money(data.totals.sentThisMonth)} />
        <PortalStat label="Devuelto este mes" value={money(data.totals.repaidThisMonth)} />
      </PortalStats>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Por revisar · {data.requested.length}</CardTitle>
          {data.requested.length === 0 ? (
            <CardDescription>No hay solicitudes.</CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {data.requested.map((advance) => (
                <li key={advance.id} className="flex flex-col gap-2 py-3">
                  <Who advance={advance} />
                  <ActionForm action={reviewAdvance} hidden={{ advanceId: advance.id }}>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        name="reason"
                        maxLength={200}
                        placeholder="Motivo (para rechazar)"
                        className="max-w-xs"
                      />
                      <SubmitButton
                        confirm="El conductor recibe un aviso. Después debes transferir el dinero y anotar la referencia."
                        confirmTitle="¿Aprobar el adelanto?"
                        confirmLabel="Sí, aprobar"
                        name="decision"
                        value="approve"
                        size="sm"
                      >
                        Aprobar
                      </SubmitButton>
                      <SubmitButton
                        confirm="Se rechaza la solicitud y el conductor recibe el motivo."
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
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Por transferir · {data.approved.length}</CardTitle>
          {data.approved.length === 0 ? (
            <CardDescription>
              No hay adelantos aprobados esperando la transferencia.
            </CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {data.approved.map((advance) => (
                <li key={advance.id} className="flex flex-col gap-2 py-3">
                  <Who advance={advance} />
                  <p className="text-sm text-muted-foreground">
                    {advance.account
                      ? `${PAYOUT_METHOD_LABELS[advance.account.method]} ${advance.account.bank} ${advance.account.account} · ${advance.account.holderId} ${advance.account.holderName}`
                      : 'El conductor aún no registró dónde cobrar.'}
                  </p>
                  <ActionForm action={markAdvanceSent} hidden={{ advanceId: advance.id }}>
                    <div className="flex flex-wrap gap-2">
                      <select
                        name="method"
                        defaultValue={advance.account?.method ?? 'pago_movil'}
                        className="h-9 rounded-md border bg-background px-2 text-sm"
                      >
                        {PAYOUT_METHODS.map((method) => (
                          <option key={method} value={method}>
                            {PAYOUT_METHOD_LABELS[method]}
                          </option>
                        ))}
                      </select>
                      <Input
                        name="reference"
                        required
                        maxLength={100}
                        placeholder="Referencia de la transferencia"
                        className="max-w-xs"
                      />
                      <SubmitButton
                        confirm="Desde este momento el conductor debe devolver este monto."
                        confirmTitle="¿Ya transferiste el adelanto?"
                        confirmLabel="Sí, ya lo transferí"
                        size="sm"
                      >
                        Marcar como entregado
                      </SubmitButton>
                    </div>
                  </ActionForm>
                  <ActionForm action={reviewAdvance} hidden={{ advanceId: advance.id }}>
                    <div className="flex flex-wrap gap-2">
                      <Input
                        name="reason"
                        maxLength={200}
                        placeholder="Motivo (para cancelar)"
                        className="max-w-xs"
                      />
                      <SubmitButton
                        confirm="Se rechaza el adelanto y el conductor recibe el motivo."
                        confirmTitle="¿Rechazar el adelanto?"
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
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Por cobrar · {data.outstanding.length}</CardTitle>
          {data.outstanding.length === 0 ? (
            <CardDescription>Nadie debe un adelanto.</CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {data.outstanding.map((advance) => (
                <li key={advance.id} className="flex flex-col gap-2 py-3">
                  <Who advance={advance} />
                  <p className="text-sm">
                    Devuelto {money(advance.repaid)} · falta{' '}
                    <span className="font-medium tabular-nums">{money(advance.outstanding)}</span>{' '}
                    <Badge variant="warning">{ADVANCE_STATUS_LABELS[advance.status]}</Badge>
                  </p>
                  {advance.report?.status === 'reported' ? (
                    <ActionForm
                      action={reviewAdvancePayment}
                      hidden={{ advanceId: advance.id, reportId: advance.report.id }}
                    >
                      <p className="text-sm">
                        Reportó un pago de {money(advance.report.amount)} por{' '}
                        {PAYOUT_METHOD_LABELS[advance.report.method]} · operación{' '}
                        {advance.report.reference}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          name="reason"
                          maxLength={200}
                          placeholder="Motivo (para rechazar)"
                          className="max-w-xs"
                        />
                        <SubmitButton
                          confirm="Se registra que el pago llegó y se descuenta del adelanto."
                          confirmTitle="¿Confirmar que llegó el pago?"
                          confirmLabel="Sí, confirmar"
                          name="decision"
                          value="confirm"
                          size="sm"
                        >
                          Llegó: confirmar
                        </SubmitButton>
                        <SubmitButton
                          confirm="Se rechaza el reporte y el conductor recibe el motivo."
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
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {data.recent.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-6">
            <CardTitle>Últimos cerrados</CardTitle>
            <ul className="flex flex-col divide-y text-sm">
              {data.recent.map((advance) => (
                <li key={advance.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="font-medium tabular-nums">{money(advance.amount)}</span>
                  <span>{advance.driver.name}</span>
                  <Badge variant={advance.status === 'repaid' ? 'success' : 'outline'}>
                    {ADVANCE_STATUS_LABELS[advance.status]}
                  </Badge>
                  <span className="text-muted-foreground">{formatDate(advance.createdAt)}</span>
                  {advance.rejectionReason ? (
                    <span className="text-muted-foreground">· {advance.rejectionReason}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
