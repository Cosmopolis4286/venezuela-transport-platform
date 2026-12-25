import {
  COLLECTION_REQUEST_NOTE_MAX,
  COLLECTION_REQUEST_NOTE_MIN,
  formatPaymentAmount,
  PAYMENT_REVIEW_HOLD_HOURS,
  type CollectionRequest,
  type OrganizationCollectionRequests,
  type OrganizationMembershipSummary,
  type OrganizationSettlement,
  type PaymentAccount,
  type PaymentMethodRule,
  type PaymentReview,
  type RefundDuePayment,
} from '@vtp/shared-types';
import { Clock, Wallet } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { OrganizationPaymentMethods } from '@/components/portal/payment-methods-panel';
import { PaymentReviewList, RefundDueList } from '@/components/portal/payment-queues';
import { StatementReconciler } from '@/components/portal/statement-reconciler';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/input';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';
import { formatDate } from '@/lib/labels';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import {
  oldestRefundMinutes,
  oldestReviewMinutes,
  soonestHoldMinutes,
  waitedLabel,
} from '@/lib/payment-queues';
import {
  cancelOwnCollectionRequest,
  chooseOwnMethod,
  confirmOwnMatching,
  confirmOwnPayment,
  markOwnRefunded,
  rejectOwnPayment,
  removeOwnAccount,
  requestOwnCollection,
  saveOwnAccount,
} from './actions';
import { LoadingBlock } from '@/components/ui/loading-block';

const REQUEST_STATUS: Record<
  CollectionRequest['status'],
  { label: string; variant: 'success' | 'warning' | 'destructive' | 'secondary' }
> = {
  pending: { label: 'En revisión', variant: 'warning' },
  approved: { label: 'Aprobada', variant: 'success' },
  rejected: { label: 'Rechazada', variant: 'destructive' },
  cancelled: { label: 'Cancelada', variant: 'secondary' },
};

export default function OrganizationPaymentsPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/payments'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Payments params={params} />
    </Suspense>
  );
}

async function Payments({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'finance.view');
  const base = `/organizations/${encodeURIComponent(organizationId)}`;
  const [{ organization, permissions }, settlement, accounts, rules, collection] =
    await Promise.all([
      apiFetch<OrganizationMembershipSummary>(base),
      apiFetch<OrganizationSettlement>(`${base}/settlement`),
      apiFetch<PaymentAccount[]>(`${base}/payment-accounts`),
      apiFetch<PaymentMethodRule[]>(`${base}/payment-methods`),
      apiFetch<OrganizationCollectionRequests>(`${base}/collection-requests`),
    ]);
  const canManage = permissions.includes('finance.manage');
  const collects = settlement.paymentCollection === 'operator';
  const [queue, refunds] =
    canManage && collects
      ? await Promise.all([
          apiFetch<PaymentReview[]>(`${base}/payments/review`),
          apiFetch<RefundDuePayment[]>(`${base}/refunds`),
        ])
      : [[], []];
  const hidden = { organizationId: organization.id };
  const now = new Date().getTime();
  const oldestReview = oldestReviewMinutes(queue, now);
  const oldestRefund = oldestRefundMinutes(refunds, now);
  const soonestHold = soonestHoldMinutes(queue, now);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link
          href={`/portal/organizations/${organization.id}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {organization.tradeName ?? organization.legalName}
        </Link>
        <PageTitle>Cobros</PageTitle>
        <p className="text-sm text-muted-foreground">
          {collects
            ? `Tu empresa recibe los pagos de los pasajeros en sus propias cuentas. Verifica cada pago informado (los puestos esperan hasta ${PAYMENT_REVIEW_HOLD_HOURS} horas), devuelve los reembolsos y págale a la plataforma su comisión (ver Liquidaciones).`
            : 'La plataforma recibe los pagos de los pasajeros y le paga a tu empresa lo que gana (ver Liquidaciones). Si quieres cobrar con tus propias cuentas, pídeselo a VTP en «Cobrar con tus propias cuentas», más abajo.'}
        </p>
      </div>

      {collects && canManage ? (
        <PortalStats>
          <PortalStat
            icon={Clock}
            tint="amber"
            label="Pagos por verificar"
            value={queue.length}
            note={
              soonestHold !== null
                ? soonestHold === 0
                  ? 'hay un apartado vencido: los puestos ya se liberaron'
                  : `un apartado vence en ${waitedLabel(soonestHold)}`
                : oldestReview !== null
                  ? `el más antiguo espera ${waitedLabel(oldestReview)}`
                  : undefined
            }
            tone={queue.length ? 'warning' : 'default'}
          />
          <PortalStat
            icon={Wallet}
            tint="blue"
            label="Reembolsos por hacer"
            value={refunds.length}
            note={
              oldestRefund !== null
                ? `el más antiguo espera ${waitedLabel(oldestRefund)}`
                : undefined
            }
          />
        </PortalStats>
      ) : null}

      {collects && canManage ? (
        <>
          <Card>
            <CardContent className="flex flex-col gap-3 p-4">
              <div className="flex flex-col gap-1">
                <CardTitle>Por verificar · {queue.length}</CardTitle>
                <CardDescription>
                  Busca cada pago en tu banco por el número de operación y el concepto.
                </CardDescription>
              </div>
              <StatementReconciler queue={queue} confirmMany={confirmOwnMatching} hidden={hidden} />
              <PaymentReviewList
                queue={queue}
                confirm={confirmOwnPayment}
                reject={rejectOwnPayment}
                hidden={hidden}
              />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex flex-col gap-3 p-4">
              <div className="flex flex-col gap-1">
                <CardTitle>Reembolsos · {refunds.length}</CardTitle>
                <CardDescription>
                  Devuélvelos por el mismo medio y registra la referencia; avisamos al pasajero.
                </CardDescription>
              </div>
              <RefundDueList refunds={refunds} markRefunded={markOwnRefunded} hidden={hidden} />
            </CardContent>
          </Card>
        </>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-1">
            <CardTitle>Lo que se debe entre tu empresa y la plataforma</CardTitle>
            <CardDescription>
              {collects
                ? 'Como cobras con tus cuentas, le debes a VTP el cargo por servicio de cada pago que recibes. Págalo y avísale a VTP para que lo registre.'
                : 'VTP cobra a los pasajeros y te paga lo que ganas; aquí ves cuánto te debe.'}{' '}
              <Link
                href={`/portal/organizations/${organization.id}/settlement`}
                className="underline"
              >
                Ver el detalle en Liquidaciones
              </Link>
              .
            </CardDescription>
          </div>
          {settlement.balances.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay movimientos.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {settlement.balances.map((b) => {
                const owes = b.balance.startsWith('-');
                return (
                  <li
                    key={b.currency}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <span className="font-medium">{b.currency}</span>
                    <span className={owes ? 'font-medium text-destructive' : 'font-medium'}>
                      {owes
                        ? `Debes a la plataforma ${formatPaymentAmount(b.balance.slice(1), b.currency)}`
                        : `La plataforma te debe ${formatPaymentAmount(b.balance, b.currency)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-1 pt-2">
        <h2 className="text-lg font-semibold">Configuración de cobros</h2>
        <p className="text-sm text-muted-foreground">
          Lo que se ajusta pocas veces: quién cobra, los métodos permitidos y tus cuentas.
        </p>
      </div>

      {!collects ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            <div className="flex flex-col gap-1">
              <CardTitle>Cobrar con tus propias cuentas</CardTitle>
              <CardDescription>
                Hoy la plataforma recibe los pagos. Si prefieres que los pasajeros le paguen directo
                a tu empresa, pídeselo a VTP: tú verificas cada pago y haces los reembolsos, y le
                pagas a la plataforma su cargo por servicio.
              </CardDescription>
            </div>
            <CollectionRequestPanel
              collection={collection}
              organizationId={organization.id}
              canManage={canManage}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-0.5">
            <CardTitle>Métodos de pago y cuentas de cobro</CardTitle>
            <CardDescription>
              {collects
                ? 'VTP libera los métodos que tu empresa puede usar; tú eliges cuáles ofrecer y en qué cuenta te pagan. Un método se ofrece solo si está permitido y tiene una cuenta activa. Pagar en efectivo al abordar siempre está disponible.'
                : 'VTP libera los métodos que tu empresa puede usar y tú eliges cuáles ofrecer. Prepara tus cuentas desde ya: las verán tus pasajeros cuando VTP apruebe tu solicitud; mientras tanto, los pagos van a las cuentas de la plataforma. El efectivo al abordar siempre está disponible.'}
            </CardDescription>
          </div>
          <OrganizationPaymentMethods
            rules={rules}
            accounts={accounts}
            collects={collects}
            canManage={canManage}
            choose={chooseOwnMethod}
            save={saveOwnAccount}
            remove={removeOwnAccount}
            hidden={hidden}
          />
        </CardContent>
      </Card>
    </>
  );
}

/** Where an organization asks to collect with its own accounts, and what became of its requests. */
function CollectionRequestPanel({
  collection,
  organizationId,
  canManage,
}: {
  collection: OrganizationCollectionRequests;
  organizationId: string;
  canManage: boolean;
}) {
  const pending = collection.requests.find((r) => r.status === 'pending');
  const hidden = { organizationId };
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-1 text-sm">
        <li>
          {collection.activeAccounts > 0 ? '✓' : '○'} Tienes {collection.activeAccounts} cuenta(s)
          de cobro activa(s){collection.activeAccounts > 0 ? '.' : ': registra una abajo.'}
        </li>
        <li>{pending ? '✓' : '○'} Enviaste la solicitud a VTP.</li>
        <li>○ VTP la aprueba y empiezas a cobrar.</li>
      </ul>
      {pending ? (
        <div className="flex flex-col gap-2 rounded-md border p-3">
          <p className="text-sm">
            <Badge variant="warning">En revisión</Badge> desde el {formatDate(pending.createdAt)}: «
            {pending.note}»
          </p>
          {canManage ? (
            <ActionForm
              action={cancelOwnCollectionRequest}
              hidden={{ ...hidden, requestId: pending.id }}
            >
              <SubmitButton
                confirm="Se cancela tu solicitud para cobrar con tus propias cuentas."
                confirmTitle="¿Cancelar la solicitud?"
                confirmLabel="Sí, cancelar"
                size="sm"
                variant="outline"
              >
                Cancelar la solicitud
              </SubmitButton>
            </ActionForm>
          ) : null}
        </div>
      ) : canManage ? (
        <ActionForm action={requestOwnCollection} hidden={hidden}>
          <label htmlFor="collection-note" className="text-sm font-medium">
            ¿Por qué quieres cobrar con tus cuentas?
          </label>
          <Textarea
            id="collection-note"
            name="note"
            required
            minLength={COLLECTION_REQUEST_NOTE_MIN}
            maxLength={COLLECTION_REQUEST_NOTE_MAX}
            placeholder="Por ejemplo: queremos recibir los pagos de nuestros pasajeros directo y ya tenemos quien verifique en el banco."
          />
          <div>
            <SubmitButton disabled={collection.activeAccounts === 0}>
              Pedirle a VTP cobrar con mis cuentas
            </SubmitButton>
          </div>
          {collection.activeAccounts === 0 ? (
            <p className="text-xs text-muted-foreground">
              Antes registra y activa al menos una cuenta de cobro (más abajo).
            </p>
          ) : null}
        </ActionForm>
      ) : (
        <p className="text-sm text-muted-foreground">
          Solo quien administra las finanzas de la empresa puede enviar la solicitud.
        </p>
      )}
      {collection.requests.filter((r) => r.status !== 'pending').length ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Solicitudes anteriores</p>
          <ul className="flex flex-col divide-y text-sm">
            {collection.requests
              .filter((r) => r.status !== 'pending')
              .map((r) => (
                <li key={r.id} className="flex flex-col gap-1 py-2">
                  <span>
                    <Badge variant={REQUEST_STATUS[r.status].variant}>
                      {REQUEST_STATUS[r.status].label}
                    </Badge>{' '}
                    {formatDate(r.createdAt)} · {r.requestedBy}
                  </span>
                  {r.decisionNote ? (
                    <span className="text-muted-foreground">
                      Respuesta de VTP: {r.decisionNote}
                    </span>
                  ) : null}
                </li>
              ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
