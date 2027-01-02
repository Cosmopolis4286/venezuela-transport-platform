import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Notice,
  PageTitle,
  Row,
  Screen,
  SkeletonList,
  Subheading,
  Text,
  useApi,
  useAuth,
  useColors,
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import {
  formatPaymentAmount,
  localTime,
  MAX_CASH_PASSENGERS,
  toNetworkIso,
  type CashSale,
  type CashSalesDay,
  type Route,
  type RouteSummary,
} from '@vtp/shared-types';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { CountStepper } from '@/components/count-stepper';
import { useT } from '@/i18n/use-t';
import { lastSegment } from '@/lib/cash';
import { noSignal, withTimeout } from '@/lib/no-signal';
import { feedback } from '@/lib/feedback';
import { newClientId } from '@/lib/outbox';
import { enqueue, useOutbox } from '@/lib/outbox-store';
import { SavedAt } from '@/lib/saved-at';

/**
 * Cash sales (ADR-033): the driver records the passengers who paid in cash on a route and segment.
 * The amount is the published fare; reports count them apart from app sales.
 */
export default function CashScreen() {
  const { t, locale } = useT();
  const money = (amount: string, currency: Parameters<typeof formatPaymentAmount>[1]) =>
    formatPaymentAmount(amount, currency, locale);
  const { organizationId, name } = useLocalSearchParams<{
    organizationId: string;
    name?: string;
  }>();
  const { api } = useAuth();
  const user = useCurrentUser();
  const outbox = useOutbox();
  const colors = useColors();
  const base = `/organizations/${organizationId}`;
  const routes = useApi<RouteSummary[]>(organizationId ? `${base}/routes` : null);
  const today = useApi<CashSalesDay>(organizationId ? `${base}/cash-sales/mine` : null);
  const [picked, setPicked] = useState<string | null>(null);
  // A line with a single published route needs no choosing.
  const onlyRoute = (routes.data ?? []).filter((r) => r.status === 'active');
  const routeId = picked ?? (onlyRoute.length === 1 ? onlyRoute[0]!.id : null);
  const route = useApi<Route>(routeId ? `${base}/routes/${routeId}` : null);
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const active = (routes.data ?? []).filter((r) => r.status === 'active');
  const stops = route.data?.stops ?? [];
  const fromIndex = stops.findIndex((s) => s.stop.id === fromId);
  const fare = route.data?.fares.find((f) => f.fromStopId === fromId && f.toStopId === toId);
  const passengers = Math.min(count, MAX_CASH_PASSENGERS);
  const amount = fare ? (Number(fare.amount) * passengers).toFixed(2) : null;
  // Recorded without signal, still to send (ADR-051).
  const unsent = outbox.pending.flatMap((item) =>
    item.kind === 'cash' && item.organizationId === organizationId ? [item] : [],
  );

  const record = async () => {
    if (!routeId || !fromId || !toId || passengers < 1) return;
    setBusy(true);
    setMessage(null);
    // Its own id and time: sent again later (no signal), it is still one sale (ADR-051).
    const body = {
      routeId,
      fromStopId: fromId,
      toStopId: toId,
      passengers,
      clientId: newClientId(),
      soldAt: new Date().toISOString(),
    };
    try {
      const sale = await withTimeout(api.request<CashSale>(`${base}/cash-sales`, { body }));
      setMessage({
        tone: 'success',
        text: t.cash.recorded(
          sale.passengers,
          sale.from.name,
          sale.to.name,
          money(sale.amount, sale.currency),
        ),
      });
      setCount(1);
      feedback('success');
      await today.reload();
    } catch (e) {
      if (noSignal(e) && fare && amount) {
        const from = stops.find((s) => s.stop.id === fromId)?.stop.name ?? '';
        const to = stops.find((s) => s.stop.id === toId)?.stop.name ?? '';
        enqueue(api, user.id, {
          id: body.clientId,
          kind: 'cash',
          organizationId,
          body,
          label: `${passengers} × ${from} → ${to}, ${money(amount, fare.currency)}`,
        });
        setMessage({
          tone: 'success',
          text: t.cash.savedOffline,
        });
        setCount(1);
        feedback('success');
      } else {
        setMessage({ tone: 'error', text: userMessage(e) });
        feedback('error');
      }
    } finally {
      setBusy(false);
    }
  };

  const confirmVoid = (sale: CashSale) =>
    Alert.alert(
      t.cash.voidTitle,
      t.cash.voidBody(
        sale.passengers,
        sale.from.name,
        sale.to.name,
        money(sale.amount, sale.currency),
      ),
      [
        { text: t.cash.keep, style: 'cancel' },
        { text: t.cash.void, style: 'destructive', onPress: () => void voidSale(sale) },
      ],
    );

  const voidSale = async (sale: CashSale) => {
    setMessage(null);
    try {
      await api.request<CashSale>(`${base}/cash-sales/${sale.id}/void`, {
        body: { reason: t.cash.voidReason },
      });
      await today.reload();
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
    }
  };

  const again = lastSegment(today.data?.sales ?? []);

  const choice = (label: string, selected: boolean, onPress: () => void, key: string) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primary : colors.card,
        borderRadius: 8,
        paddingVertical: 10,
        paddingHorizontal: 12,
      }}
    >
      <Text style={{ color: selected ? colors.primaryText : colors.text, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <Screen>
      <PageTitle title={t.cash.title} />
      <Body muted>{t.cash.intro(name)}</Body>

      {routes.savedAt ? <SavedAt savedAt={routes.savedAt} /> : null}

      {again && !toId ? (
        <Button
          variant="secondary"
          icon="repeat"
          title={t.cash.repeatLast(again.fromName, again.toName)}
          onPress={() => {
            setPicked(again.routeId);
            setFromId(again.fromId);
            setToId(again.toId);
            setCount(1);
            feedback('success');
          }}
        />
      ) : null}

      <Subheading>{t.cash.route}</Subheading>
      {routes.loading && !routes.data ? <SkeletonList count={2} /> : null}
      {routes.data && !active.length ? <Body muted>{t.cash.noRoutes}</Body> : null}
      <View style={{ gap: 8 }}>
        {active.map((r) =>
          choice(
            r.name,
            r.id === routeId,
            () => {
              setPicked(r.id);
              setFromId(null);
              setToId(null);
            },
            r.id,
          ),
        )}
      </View>

      {routeId && !route.data && route.error ? (
        <Banner tone="warning">{t.cash.notSaved}</Banner>
      ) : null}
      {routeId && route.data ? (
        <>
          <Subheading>{t.cash.boardAt}</Subheading>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {stops.slice(0, -1).map((s) =>
              choice(
                s.stop.name,
                s.stop.id === fromId,
                () => {
                  setFromId(s.stop.id);
                  setToId(null);
                },
                `from-${s.stop.id}`,
              ),
            )}
          </View>
        </>
      ) : null}

      {fromId ? (
        <>
          <Subheading>{t.cash.alightAt}</Subheading>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {stops
              .slice(fromIndex + 1)
              .map((s) =>
                choice(
                  s.stop.name,
                  s.stop.id === toId,
                  () => setToId(s.stop.id),
                  `to-${s.stop.id}`,
                ),
              )}
          </View>
        </>
      ) : null}

      {toId ? (
        <>
          <Subheading>{t.cash.passengers}</Subheading>
          <CountStepper
            value={count}
            max={MAX_CASH_PASSENGERS}
            onChange={setCount}
            fewer={t.cash.fewer}
            more={t.cash.more}
          />
          {fare && amount ? (
            <Body>
              {t.cash.charged(
                money(amount, fare.currency),
                passengers,
                money(fare.amount, fare.currency),
              )}
            </Body>
          ) : (
            <Banner tone="warning">{t.cash.noFare}</Banner>
          )}
          <Button
            title={t.cash.record}
            size="large"
            loading={busy}
            disabled={!fare || passengers < 1}
            onPress={() => void record()}
          />
        </>
      ) : null}

      <Notice message={message} />

      {unsent.length ? (
        <>
          <Subheading>{t.cash.toSend(unsent.length)}</Subheading>
          {unsent.map((item) => (
            <Card key={item.id}>
              <Row>
                <Badge label={localTime(toNetworkIso(item.body.soldAt))} />
                <Badge label={t.cash.notSent} tone="warning" />
              </Row>
              <Body>{item.label}</Body>
            </Card>
          ))}
        </>
      ) : null}

      <Subheading>{t.cash.today}</Subheading>
      {today.data?.totals.length ? (
        <Card>
          {today.data.totals.map((total) => (
            <Body key={total.currency}>
              {t.cash.totalLine(total.passengers, money(total.amount, total.currency))}
            </Body>
          ))}
        </Card>
      ) : (
        <Body muted>{t.cash.noneToday}</Body>
      )}
      {today.data?.sales
        .slice()
        .reverse()
        .map((sale) => (
          <Card key={sale.id}>
            <Row>
              <Badge label={localTime(toNetworkIso(sale.recordedAt))} />
              {sale.voidedAt ? <Badge label={t.cash.voided} tone="warning" /> : null}
            </Row>
            <Body>
              {sale.passengers} × {sale.from.name} → {sale.to.name} ·{' '}
              {money(sale.amount, sale.currency)}
            </Body>
            <Body muted>{sale.route.name}</Body>
            {sale.voidedAt ? null : (
              <Button title={t.cash.void} variant="secondary" onPress={() => confirmVoid(sale)} />
            )}
          </Card>
        ))}
    </Screen>
  );
}
