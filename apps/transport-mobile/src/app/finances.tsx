import {
  PAYOUT_METHOD_LABELS,
  formatMoney,
  formatPaymentAmount,
  type OrganizationSettlement,
  type Payout,
  type RefundDuePayment,
} from '@vtp/shared-types';
import {
  Badge,
  Body,
  Button,
  Card,
  Heading,
  LoadError,
  PageTitle,
  Row,
  Screen,
  Subheading,
  formatDate,
  useApi,
} from '@vtp/mobile-core';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl } from 'react-native';
import { balanceText } from '@/lib/finances';
import { SavedAt } from '@/lib/saved-at';
import { confirmSensitive } from '@/lib/sensitive-access';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/**
 * Operaciones móviles, cobros (read only): the line's balance with the platform per currency, the
 * payouts it received and the refunds waiting for it. Payouts and refunds are done in the portal.
 */
export default function Finances() {
  const { organizationId, name, manage } = useLocalSearchParams<{
    organizationId: string;
    name: string;
    manage?: string;
  }>();
  // The money screens ask for the fingerprint or PIN again after a few minutes (no data before).
  const [access, setAccess] = useState<'checking' | 'ok' | 'denied'>('checking');
  const check = async () => {
    setAccess('checking');
    setAccess(
      (await confirmSensitive('Confirma que eres tú para ver los cobros')) ? 'ok' : 'denied',
    );
  };
  useEffect(() => {
    void confirmSensitive('Confirma que eres tú para ver los cobros').then((ok) =>
      setAccess(ok ? 'ok' : 'denied'),
    );
  }, []);
  const open = access === 'ok' && !!organizationId;
  const base = `/organizations/${organizationId}`;
  const settlement = useApi<OrganizationSettlement>(open ? `${base}/settlement` : null);
  const payouts = useApi<Payout[]>(open ? `${base}/payouts` : null);
  const refunds = useApi<RefundDuePayment[]>(open && manage === '1' ? `${base}/refunds` : null);
  const { reload: reloadSettlement } = settlement;
  const { reload: reloadPayouts } = payouts;
  const { reload: reloadRefunds } = refunds;
  const reloadAll = async () => {
    await Promise.all([reloadSettlement(), reloadPayouts(), reloadRefunds()]);
  };
  useRefreshOnFocus(reloadAll);

  if (access !== 'ok') {
    return (
      <Screen>
        <PageTitle title="Cobros" subtitle={name} />
        <Body muted>
          {access === 'checking'
            ? 'Confirmando…'
            : 'Para ver los cobros confirma con tu huella, tu cara o el PIN del teléfono.'}
        </Body>
        {access === 'denied' ? <Button title="Confirmar" onPress={() => void check()} /> : null}
      </Screen>
    );
  }

  const sent = payouts.data?.filter((p) => !p.voidedAt).slice(0, 10);

  return (
    <Screen
      refreshControl={
        <RefreshControl refreshing={settlement.loading} onRefresh={() => void reloadAll()} />
      }
    >
      <PageTitle title="Cobros" subtitle={name} />
      {settlement.savedAt ? <SavedAt savedAt={settlement.savedAt} /> : null}
      {settlement.error && !settlement.data ? (
        <LoadError onRetry={settlement.reload} loading={settlement.loading}>
          {settlement.error.userMessage}
        </LoadError>
      ) : null}

      <Subheading>Saldo con VTP</Subheading>
      {settlement.data?.balances.length ? (
        settlement.data.balances.map((b) => {
          const state = balanceText(b);
          return (
            <Card key={b.currency}>
              <Row>
                <Body>{b.currency === 'USD' ? 'Dólares' : 'Bolívares'}</Body>
                <Badge label={state.text} tone={state.tone} />
              </Row>
              <Heading>{formatMoney(b.earned, b.currency)}</Heading>
              <Body muted>Te corresponde</Body>
              <Body muted>Ventas: {formatMoney(b.gross, b.currency)}</Body>
              <Body muted>Comisión: {formatMoney(b.commission, b.currency)}</Body>
              <Body muted>Cobrado por ti: {formatMoney(b.collected, b.currency)}</Body>
              <Body muted>Pagado por VTP: {formatMoney(b.paidOut, b.currency)}</Body>
            </Card>
          );
        })
      ) : settlement.data ? (
        <Body muted>Todavía no hay ventas.</Body>
      ) : null}

      <Subheading>Pagos recibidos</Subheading>
      {sent?.length ? (
        sent.map((p) => (
          <Card key={p.id}>
            <Row>
              <Body>{formatMoney(p.amount, p.currency)}</Body>
              <Badge
                label={p.status === 'pending' ? 'Por enviar' : 'Enviado'}
                tone={p.status === 'pending' ? 'warning' : 'success'}
              />
            </Row>
            <Body muted>
              {formatDate(p.createdAt)} · {PAYOUT_METHOD_LABELS[p.method]}
              {p.driver ? ` · ${p.driver.name}` : ''}
            </Body>
            {p.reference ? <Body muted>Operación {p.reference}</Body> : null}
          </Card>
        ))
      ) : payouts.data ? (
        <Body muted>Aún no hay pagos.</Body>
      ) : null}

      {manage === '1' ? (
        <>
          <Subheading>Devoluciones por hacer</Subheading>
          {refunds.data?.length ? (
            refunds.data.map((r) => (
              <Card key={r.paymentId}>
                <Row>
                  <Body>{r.bookingCode}</Body>
                  <Body>{formatPaymentAmount(r.refundAmount, r.currency)}</Body>
                </Row>
                <Body muted>{r.payer.name ?? r.payer.email ?? r.payer.phone ?? 'Pasajero'}</Body>
              </Card>
            ))
          ) : refunds.data ? (
            <Body muted>No hay devoluciones pendientes.</Body>
          ) : null}
        </>
      ) : null}
      <Body muted>Los pagos y las devoluciones se registran en el portal web.</Body>
    </Screen>
  );
}
