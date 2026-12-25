import {
  CURRENCIES,
  PAYOUT_METHODS,
  PAYOUT_METHOD_LABELS,
  ORGANIZATION_TYPE_LABELS,
  type AdminSettlementSummary,
  type Payout,
  type PaymentMethodRule,
  userHasPermission,
  type ScheduledSetting,
  type SettlementEntry,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { cursorFromQuery } from '@/lib/period';
import { entriesPageParam, entriesPageQuery, splitEntriesPage } from '@/lib/settlement';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { PaymentMethodRules } from '@/components/portal/method-rules';
import { RefundTierFields } from '@/components/portal/refund-policy';
import {
  PayoutLine,
  DriverBalances,
  SettlementBalances,
  SettlementEntries,
} from '@/components/portal/settlement-summary';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { monthParam } from '@/lib/month';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { setMethodRule } from '../../payments/actions';
import {
  approvePayout,
  approveVoid,
  cancelVoid,
  createPayout,
  setOrganizationPolicy,
  voidPayout,
} from '../actions';
import { ScheduleForm, ScheduledList } from '../scheduled-settings';
import { LoadingBlock } from '@/components/ui/loading-block';

export default function AdminOrganizationSettlementPage({
  params,
  searchParams,
}: PageProps<'/admin/settlements/[organizationId]'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <OrganizationSettlementView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function OrganizationSettlementView({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePlatformPermission('finance.manage');
  const canAllow = userHasPermission(user, 'payment-methods.manage');
  const { organizationId } = await params;
  const query = await searchParams;
  const month = monthParam(query.month);
  const payoutsBefore = cursorFromQuery(query.payoutsBefore);
  const entriesPage = entriesPageParam(query.entriesPage);
  const base = `/admin/organizations/${encodeURIComponent(organizationId)}`;
  const [settlement, entriesRaw, payouts, allScheduled, rules] = await Promise.all([
    apiFetch<AdminSettlementSummary>(`${base}/settlement`),
    apiFetch<SettlementEntry[]>(
      `${base}/settlement/entries?month=${month}&${entriesPageQuery(entriesPage)}`,
    ),
    apiFetch<Payout[]>(
      `${base}/payouts${payoutsBefore ? `?before=${encodeURIComponent(payoutsBefore)}` : ''}`,
    ),
    apiFetch<ScheduledSetting[]>('/admin/scheduled-settings'),
    canAllow ? apiFetch<PaymentMethodRule[]>(`${base}/payment-methods`) : Promise.resolve(null),
  ]);
  const { rows: entries, hasMore } = splitEntriesPage(entriesRaw);
  const scheduled = allScheduled.filter((item) => item.organization?.id === organizationId);
  const hidden = { organizationId: settlement.organizationId };
  const owed = settlement.balances.filter((b) => b.balance !== '0.00');

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/settlements" className="text-sm text-muted-foreground hover:underline">
          ← Liquidaciones
        </Link>
        <PageTitle>{settlement.organization.name}</PageTitle>
        <p className="text-sm text-muted-foreground">
          {ORGANIZATION_TYPE_LABELS[settlement.organization.type]} · liquidación
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Saldo</CardTitle>
          <SettlementBalances
            settlement={settlement}
            onDemand={['taxi_line', 'moto_line'].includes(settlement.organization.type)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Conductores</CardTitle>
            <CardDescription>
              Rutas que les pagan a sus conductores (ADR-030). Haz la transferencia a la cuenta que
              indicó cada conductor y regístrala aquí; no se le puede pagar más que su saldo.
            </CardDescription>
          </div>
          <DriverBalances
            drivers={settlement.drivers}
            pay={(row) => (
              // A negative balance is what the driver owes in commissions (ADR-045): record what they pay.
              <ActionForm
                action={createPayout}
                hidden={{
                  ...hidden,
                  driverUserId: row.driver!.id,
                  currency: row.currency,
                  direction: row.balance.startsWith('-') ? 'from_operator' : 'to_operator',
                }}
                resetOnSuccess
              >
                <div className="grid gap-2 sm:grid-cols-4">
                  <Input
                    name="amount"
                    inputMode="decimal"
                    required
                    defaultValue={row.balance.replace(/^-/, '')}
                    aria-label={`Monto para ${row.driver!.name}`}
                  />
                  <Select
                    name="method"
                    defaultValue={row.payoutAccount?.method ?? 'pago_movil'}
                    aria-label="Medio"
                  >
                    {PAYOUT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {PAYOUT_METHOD_LABELS[method]}
                      </option>
                    ))}
                  </Select>
                  <Input name="reference" required maxLength={120} placeholder="Referencia" />
                  <SubmitButton size="sm">
                    {row.balance.startsWith('-')
                      ? 'Registrar lo que pagó el conductor'
                      : 'Registrar pago al conductor'}
                  </SubmitButton>
                </div>
              </ActionForm>
            )}
          />
        </CardContent>
      </Card>

      {rules ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-1">
              <CardTitle>Métodos de pago de esta empresa</CardTitle>
              <CardDescription>
                Un método bloqueado aquí no se ofrece en las reservas de esta empresa, aunque tenga
                cuenta activa. Si la plataforma lo bloqueó para todos, sigue bloqueado. El efectivo
                (pagar al abordar) no se puede apagar.
              </CardDescription>
            </div>
            <PaymentMethodRules
              rules={rules}
              save={setMethodRule}
              hidden={hidden}
              forOrganization
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Política de esta empresa</CardTitle>
            <CardDescription>
              Deja la comisión vacía y desmarca los tramos propios para usar la política general.
              Los cambios se aplican desde ahora: las reservas ya pagadas conservan su comisión.
            </CardDescription>
          </div>
          <Link
            href={`/admin/settlements/history?organizationId=${organizationId}`}
            className="text-sm underline"
          >
            Ver historial de cambios
          </Link>
          <ActionForm action={setOrganizationPolicy} hidden={hidden}>
            <Field label="Comisión (%)" htmlFor="commissionRate">
              <Input
                id="commissionRate"
                name="commissionRate"
                inputMode="decimal"
                className="w-32"
                placeholder="por defecto"
                defaultValue={settlement.commissionOverride ?? ''}
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="ownTiers"
                defaultChecked={settlement.refundTiersOverride !== null}
              />
              Tramos de reembolso propios (si no, los generales)
            </label>
            <RefundTierFields tiers={settlement.refundTiers} />
            <Field
              label="¿Quién recibe los pagos de los pasajeros?"
              htmlFor="paymentCollection"
              hint="Si cobra la empresa, usa sus propias cuentas, verifica sus pagos y sus reembolsos en el portal, y le debe la comisión a la plataforma. Aplica a los pagos que empiecen desde ahora."
            >
              <Select
                id="paymentCollection"
                name="paymentCollection"
                className="max-w-sm"
                defaultValue={settlement.paymentCollection}
              >
                <option value="platform">La plataforma (por defecto)</option>
                <option value="operator">La empresa, en sus propias cuentas</option>
              </Select>
            </Field>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="acceptsTripPacks"
                className="mt-1"
                defaultChecked={settlement.acceptsTripPacks}
              />
              <span>
                Acepta paquetes de viajes en sus rutas suburbanas. La plataforma le paga su tarifa
                normal del tramo, menos la comisión, por cada viaje usado. Actívalo después de
                acordarlo con la empresa.
              </span>
            </label>
            <Field label="Motivo (opcional)" htmlFor="orgReason" hint="Queda en el historial">
              <Input
                id="orgReason"
                name="reason"
                minLength={3}
                maxLength={300}
                className="w-full max-w-md"
              />
            </Field>
            <div>
              <SubmitButton variant="outline">Guardar política</SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Cambios programados · {scheduled.length}</CardTitle>
            <CardDescription>
              Una comisión o unos tramos propios de esta empresa que empiezan a regir solos en una
              fecha; así se le puede avisar con tiempo. Las reservas ya pagadas conservan su
              comisión.
            </CardDescription>
          </div>
          <ScheduledList items={scheduled} />
          <ScheduleForm organizationId={organizationId} tiers={settlement.refundTiers} />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Registrar un pago</CardTitle>
            <CardDescription>
              Primero haz (o recibe) la transferencia; luego regístrala aquí con su referencia. No
              se puede pagar a la empresa más que su saldo, ni cobrarle más de lo que debe.
            </CardDescription>
          </div>
          {owed.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay saldo pendiente.</p>
          ) : (
            <ActionForm action={createPayout} hidden={hidden} resetOnSuccess>
              <Field label="Tipo" htmlFor="direction">
                <Select
                  id="direction"
                  name="direction"
                  className="max-w-sm"
                  defaultValue={owed[0]!.balance.startsWith('-') ? 'from_operator' : 'to_operator'}
                >
                  <option value="to_operator">Pago de la plataforma a la empresa</option>
                  <option value="from_operator">
                    Pago de la empresa a la plataforma (comisión)
                  </option>
                </Select>
              </Field>
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Moneda" htmlFor="currency">
                  <Select id="currency" name="currency" defaultValue={owed[0]!.currency}>
                    {CURRENCIES.map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Monto" htmlFor="amount">
                  <Input id="amount" name="amount" inputMode="decimal" required />
                </Field>
                <Field label="Medio" htmlFor="method">
                  <Select id="method" name="method" defaultValue="bank_transfer">
                    {PAYOUT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {PAYOUT_METHOD_LABELS[method]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Referencia" htmlFor="reference">
                  <Input id="reference" name="reference" required maxLength={120} />
                </Field>
              </div>
              <Field label="Nota (opcional)" htmlFor="note">
                <Input id="note" name="note" maxLength={500} placeholder="Semana 44" />
              </Field>
              <div>
                <SubmitButton>Registrar pago</SubmitButton>
              </div>
            </ActionForm>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Pagos registrados</CardTitle>
          {payouts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay pagos.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {payouts.map((payout) => (
                <PayoutLine key={payout.id} payout={payout} staff>
                  <PayoutApprovalActions payout={payout} />
                </PayoutLine>
              ))}
            </ul>
          )}
          {payouts.length >= 100 ? (
            <Link
              className="text-sm underline"
              href={`?${new URLSearchParams({ month, payoutsBefore: payouts.at(-1)!.createdAt })}`}
            >
              Ver pagos anteriores
            </Link>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <CardTitle>Reservas pagadas</CardTitle>
            <form className="flex gap-2">
              <Input type="month" name="month" defaultValue={month} aria-label="Mes" />
              <Button type="submit" variant="outline">
                Ver
              </Button>
            </form>
          </div>
          <SettlementEntries
            entries={entries}
            page={entriesPage}
            newerHref={
              entriesPage > 1 ? `?month=${month}&entriesPage=${entriesPage - 1}` : undefined
            }
            olderHref={hasMore ? `?month=${month}&entriesPage=${entriesPage + 1}` : undefined}
          />
        </CardContent>
      </Card>
    </>
  );
}

/** What staff can do with a payout: approve it, or ask to void it and approve the request (ADR-211). */
function PayoutApprovalActions({ payout }: { payout: Payout }) {
  if (payout.voidedAt) return null;
  const waiting = payout.approval.needed > payout.approval.approvedBy;
  return (
    <div className="flex flex-col gap-2">
      {waiting ? (
        <ActionForm action={approvePayout} hidden={{ payoutId: payout.id }}>
          <SubmitButton
            confirm="Das tu aprobación a este pago. Con todas las aprobaciones necesarias queda listo para pagar."
            confirmTitle="¿Aprobar este pago?"
            confirmLabel="Sí, aprobar"
            size="sm"
          >
            Aprobar pago
          </SubmitButton>
        </ActionForm>
      ) : null}
      {payout.voidRequest ? (
        <div className="flex flex-wrap gap-2">
          <ActionForm action={approveVoid} hidden={{ payoutId: payout.id }}>
            <SubmitButton
              confirm="El pago se anula. No se puede deshacer."
              confirmTitle="¿Anular este pago?"
              confirmLabel="Sí, anular"
              size="sm"
              variant="outline"
            >
              Aprobar la anulación
            </SubmitButton>
          </ActionForm>
          <ActionForm action={cancelVoid} hidden={{ payoutId: payout.id }}>
            <SubmitButton
              confirm="Se retira la solicitud de anulación y el pago sigue vigente."
              confirmTitle="¿Retirar la solicitud?"
              confirmLabel="Sí, retirar"
              size="sm"
              variant="ghost"
            >
              Retirar la solicitud
            </SubmitButton>
          </ActionForm>
        </div>
      ) : (
        <ActionForm action={voidPayout} hidden={{ payoutId: payout.id }}>
          <div className="flex flex-wrap items-end gap-2">
            <Input
              name="reason"
              required
              minLength={3}
              maxLength={500}
              className="max-w-sm"
              placeholder="Motivo para anularlo"
              aria-label="Motivo de la anulación"
            />
            <SubmitButton size="sm" variant="outline">
              Pedir anulación
            </SubmitButton>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
