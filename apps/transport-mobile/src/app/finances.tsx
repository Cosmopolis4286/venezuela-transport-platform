import {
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
import { useT } from '@/i18n/use-t';
import { balanceText } from '@/lib/finances';
import { SavedAt } from '@/lib/saved-at';
import { confirmSensitive } from '@/lib/sensitive-access';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/**
 * Operaciones móviles, cobros (read only): the line's balance with the platform per currency, the
 * payouts it received and the refunds waiting for it. Payouts and refunds are done in the portal.
 */
export default function Finances() {
  const { t, locale } = useT();
  const { organizationId, name, manage } = useLocalSearchParams<{
    organizationId: string;
    name: string;
    manage?: string;
  }>();
  // The money screens ask for the fingerprint or PIN again after a few minutes (no data before).
  const [access, setAccess] = useState<'checking' | 'ok' | 'denied'>('checking');
  const check = async () => {
    setAccess('checking');
    setAccess((await confirmSensitive(t.finances.confirm)) ? 'ok' : 'denied');
  };
  useEffect(() => {
    void confirmSensitive(t.finances.confirm).then((ok) => setAccess(ok ? 'ok' : 'denied'));
    // Asked once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        <PageTitle title={t.finances.title} subtitle={name} />
        <Body muted>{access === 'checking' ? t.finances.checking : t.finances.denied}</Body>
        {access === 'denied' ? (
          <Button title={t.finances.confirmButton} onPress={() => void check()} />
        ) : null}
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
      <PageTitle title={t.finances.title} subtitle={name} />
      {settlement.savedAt ? <SavedAt savedAt={settlement.savedAt} /> : null}
      {settlement.error && !settlement.data ? (
        <LoadError onRetry={settlement.reload} loading={settlement.loading}>
          {settlement.error.userMessage}
        </LoadError>
      ) : null}

      <Subheading>{t.finances.balance}</Subheading>
      {settlement.data?.balances.length ? (
        settlement.data.balances.map((b) => {
          const state = balanceText(b, locale);
          return (
            <Card key={b.currency}>
              <Row>
                <Body>{b.currency === 'USD' ? t.finances.dollars : t.finances.bolivars}</Body>
                <Badge label={state.text} tone={state.tone} />
              </Row>
              <Heading>{formatMoney(b.earned, b.currency, locale)}</Heading>
              <Body muted>{t.finances.owed}</Body>
              <Body muted>{t.finances.sales(formatMoney(b.gross, b.currency, locale))}</Body>
              <Body muted>
                {t.finances.commission(formatMoney(b.commission, b.currency, locale))}
              </Body>
              <Body muted>
                {t.finances.collected(formatMoney(b.collected, b.currency, locale))}
              </Body>
              <Body muted>{t.finances.paidOut(formatMoney(b.paidOut, b.currency, locale))}</Body>
            </Card>
          );
        })
      ) : settlement.data ? (
        <Body muted>{t.finances.noSales}</Body>
      ) : null}

      <Subheading>{t.finances.payouts}</Subheading>
      {sent?.length ? (
        sent.map((p) => (
          <Card key={p.id}>
            <Row>
              <Body>{formatMoney(p.amount, p.currency, locale)}</Body>
              <Badge
                label={p.status === 'pending' ? t.finances.toSend : t.finances.sent}
                tone={p.status === 'pending' ? 'warning' : 'success'}
              />
            </Row>
            <Body muted>
              {formatDate(p.createdAt, locale)} · {t.payoutMethod[p.method]}
              {p.driver ? ` · ${p.driver.name}` : ''}
            </Body>
            {p.reference ? <Body muted>{t.finances.operation(p.reference)}</Body> : null}
          </Card>
        ))
      ) : payouts.data ? (
        <Body muted>{t.finances.noPayouts}</Body>
      ) : null}

      {manage === '1' ? (
        <>
          <Subheading>{t.finances.refunds}</Subheading>
          {refunds.data?.length ? (
            refunds.data.map((r) => (
              <Card key={r.paymentId}>
                <Row>
                  <Body>{r.bookingCode}</Body>
                  <Body>{formatPaymentAmount(r.refundAmount, r.currency, locale)}</Body>
                </Row>
                <Body muted>
                  {r.payer.name ?? r.payer.email ?? r.payer.phone ?? t.finances.passenger}
                </Body>
              </Card>
            ))
          ) : refunds.data ? (
            <Body muted>{t.finances.noRefunds}</Body>
          ) : null}
        </>
      ) : null}
      <Body muted>{t.finances.portalNote}</Body>
    </Screen>
  );
}
