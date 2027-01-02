import {
  Banner,
  BarChart,
  Body,
  Button,
  Card,
  EmptyState,
  Field,
  HBarList,
  Row,
  LoadError,
  PageTitle,
  Screen,
  Segmented,
  SkeletonCard,
  Subheading,
  useApi,
  useAuth,
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import {
  addDaysIso,
  CURRENCIES,
  EXPENSE_KINDS,
  formatPaymentAmount,
  OWN_RIDE_METHODS,
  OWN_RIDE_MODES,
  todayInVenezuela,
  type Currency,
  type ExpenseKind,
  type ExpenseTrip,
  type OwnRideMethod,
  type OwnRideMode,
  type ProfitSummary,
} from '@vtp/shared-types';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, RefreshControl, View } from 'react-native';
import { ProfitHero } from '@/components/profit-hero';
import { useT } from '@/i18n/use-t';
import { dayStats, incomeSources } from '@/lib/profit-insights';
import { costsByTrip, tripPickerLabel } from '@/lib/trip-costs';
import { noSignal, withTimeout } from '@/lib/no-signal';
import { newClientId } from '@/lib/outbox';
import { enqueue, useOutbox } from '@/lib/outbox-store';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

type Period = 'week' | 'month';
type Form = 'ride' | 'expense' | null;

/** "My profit" (ADR-075): what the app paid, the cash recorded, minus the driver's own expenses. */
/** Every day from `from` to `to`, oldest first (a range of at most 30 days). */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let date = from; date <= to && days.length < 62; date = addDaysIso(date, 1)) days.push(date);
  return days;
}

export default function Profit() {
  const { api } = useAuth();
  const { t, locale } = useT();
  const money = (amount: string, currency: Currency) =>
    formatPaymentAmount(amount, currency, locale);
  const user = useCurrentUser();
  const outbox = useOutbox();
  const [period, setPeriod] = useState<Period>('week');
  const to = todayInVenezuela();
  const from = addDaysIso(to, period === 'week' ? -6 : -29);
  const length = period === 'week' ? 7 : 30;
  const profit = useApi<ProfitSummary>(`/me/profit?from=${from}&to=${to}`);
  // The same number of days just before, to say whether this period went better or worse.
  const before = useApi<ProfitSummary>(
    `/me/profit?from=${addDaysIso(from, -length)}&to=${addDaysIso(from, -1)}`,
  );
  const [form, setForm] = useState<Form>(null);
  const trips = useApi<ExpenseTrip[]>('/me/expenses/trips');
  const { reload } = profit;
  const reloadBefore = before.reload;
  const reloadTrips = trips.reload;
  useRefreshOnFocus(async () => {
    await Promise.all([reload(), reloadBefore(), reloadTrips()]);
  });

  const [kind, setKind] = useState<ExpenseKind>('fuel');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  // The departure this cost belongs to ('none' = just mine) and whether the company sees it.
  const [tripId, setTripId] = useState<string>('none');
  const [share, setShare] = useState<'no' | 'yes'>('no');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Confirmation of the last thing recorded; the form closes so the result is in sight.
  const [done, setDone] = useState<string | null>(null);
  const [showAllExpenses, setShowAllExpenses] = useState(false);
  const [showAllRides, setShowAllRides] = useState(false);

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request('/me/expenses', {
        method: 'POST',
        body: {
          kind,
          currency,
          amount: amount.trim().replace(',', '.'),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(tripId !== 'none'
            ? { tripId, ...(share === 'yes' ? { shareWithOrganization: true } : {}) }
            : {}),
        },
      });
      setAmount('');
      setNote('');
      setTripId('none');
      setShare('no');
      setForm(null);
      setDone(t.profit.savedExpense);
      await reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Rides done outside the platform (ADR-198): private books, also without signal.
  const [ownMode, setOwnMode] = useState<OwnRideMode>('taxi');
  const [ownMethod, setOwnMethod] = useState<OwnRideMethod>('cash');
  const [ownCurrency, setOwnCurrency] = useState<Currency>('USD');
  const [ownAmount, setOwnAmount] = useState('');
  const [ownPassengers, setOwnPassengers] = useState('1');
  const [ownNote, setOwnNote] = useState('');
  const [ownBusy, setOwnBusy] = useState(false);
  const [ownMessage, setOwnMessage] = useState<string | null>(null);
  const validOwn =
    /^\d{1,10}([.,]\d{1,2})?$/.test(ownAmount.trim()) &&
    Number(ownAmount.replace(',', '.')) > 0 &&
    Number(ownPassengers) >= 1;
  const unsentOwn = outbox.pending.flatMap((item) => (item.kind === 'own' ? [item] : []));

  const addOwn = async () => {
    if (!user) return;
    setOwnBusy(true);
    setOwnMessage(null);
    const body = {
      clientId: newClientId(),
      mode: ownMode,
      amount: ownAmount.trim().replace(',', '.'),
      currency: ownCurrency,
      passengers: Math.min(Math.max(Math.floor(Number(ownPassengers)) || 1, 1), 60),
      paymentMethod: ownMethod,
      occurredOn: todayInVenezuela(),
      ...(ownNote.trim() ? { note: ownNote.trim() } : {}),
    };
    try {
      await withTimeout(api.request('/me/own-rides', { body }));
      setOwnMessage(null);
      setDone(t.profit.ownSaved);
      setForm(null);
      setOwnAmount('');
      setOwnNote('');
      setOwnPassengers('1');
      await reload();
    } catch (e) {
      if (noSignal(e)) {
        enqueue(api, user.id, {
          id: body.clientId,
          kind: 'own',
          body,
          label: `${t.ownMode[ownMode]} · ${money(body.amount, ownCurrency)}`,
        });
        setOwnMessage(t.profit.ownSavedOffline);
        setOwnAmount('');
        setOwnNote('');
        setOwnPassengers('1');
      } else {
        setOwnMessage(userMessage(e));
      }
    } finally {
      setOwnBusy(false);
    }
  };

  const confirmDelete = (action: () => Promise<void>) =>
    Alert.alert(t.profit.deleteTitle, t.profit.deleteBody, [
      { text: t.profit.deleteCancel, style: 'cancel' },
      { text: t.profit.delete, style: 'destructive', onPress: () => void action() },
    ]);

  /** Fill the expense form with a past one: fuel and the like repeat every day. */
  const repeatExpense = (e: ProfitSummary['expenses'][number]) => {
    setKind(e.kind);
    setCurrency(e.currency);
    setAmount(e.amount);
    setNote(e.note ?? '');
    setTripId('none');
    setShare('no');
    setDone(null);
    setForm('expense');
  };

  const removeOwn = async (id: string) => {
    try {
      await api.request(`/me/own-rides/${id}`, { method: 'DELETE' });
      await reload();
    } catch (e) {
      setOwnMessage(userMessage(e));
    }
  };

  const remove = async (id: string) => {
    try {
      await api.request(`/me/expenses/${id}`, { method: 'DELETE' });
      await reload();
    } catch (e) {
      setError(userMessage(e));
    }
  };

  const setSharing = async (id: string, shared: boolean) => {
    try {
      await api.request(`/me/expenses/${id}/sharing`, { method: 'PUT', body: { shared } });
      await reload();
    } catch (e) {
      setError(userMessage(e));
    }
  };

  const data = profit.data;
  const tripCosts = costsByTrip(data?.expenses ?? []);
  const validAmount =
    /^\d{1,10}([.,]\d{1,2})?$/.test(amount.trim()) && Number(amount.replace(',', '.')) > 0;
  return (
    <Screen refreshControl={<RefreshControl refreshing={profit.loading} onRefresh={reload} />}>
      <PageTitle title={t.profit.title} />
      <Body muted>{t.profit.intro}</Body>
      <Segmented
        options={[
          { value: 'week', label: t.profit.days7 },
          { value: 'month', label: t.profit.days30 },
        ]}
        value={period}
        onChange={setPeriod}
      />
      {profit.error ? (
        <LoadError onRetry={profit.reload} loading={profit.loading}>
          {userMessage(profit.error)}
        </LoadError>
      ) : null}
      {profit.loading && !data ? <SkeletonCard /> : null}
      {data && data.byCurrency.length === 0 ? (
        <EmptyState
          icon="stats-chart-outline"
          title={t.profit.emptyTitle}
          hint={t.profit.emptyHint}
          actionTitle={t.profit.registerRide}
          onAction={() => setForm('ride')}
        />
      ) : null}
      {(data?.byCurrency ?? []).map((f) => (
        <ProfitHero
          key={f.currency}
          figures={f}
          previous={before.data?.byCurrency.find((p) => p.currency === f.currency)}
          days={length}
          locale={locale}
        />
      ))}

      <Subheading>{t.profit.register}</Subheading>
      <Row>
        <View style={{ flex: 1 }}>
          <Button
            variant={form === 'ride' ? 'primary' : 'secondary'}
            icon="add"
            title={form === 'ride' ? t.profit.close : t.profit.registerRide}
            onPress={() => setForm(form === 'ride' ? null : 'ride')}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            variant={form === 'expense' ? 'primary' : 'secondary'}
            icon="add"
            title={form === 'expense' ? t.profit.close : t.profit.registerExpense}
            onPress={() => setForm(form === 'expense' ? null : 'expense')}
          />
        </View>
      </Row>
      {done && form === null ? <Banner tone="success">{done}</Banner> : null}
      {form === 'ride' ? (
        <Card>
          <Subheading>{t.profit.addOwn}</Subheading>
          <Body muted>{t.profit.ownIntro}</Body>
          <Segmented
            label={t.profit.service}
            options={OWN_RIDE_MODES.map((m) => ({ value: m, label: t.ownMode[m] }))}
            value={ownMode}
            onChange={setOwnMode}
          />
          <Segmented
            label={t.profit.howPaid}
            options={OWN_RIDE_METHODS.map((m) => ({ value: m, label: t.ownMethod[m] }))}
            value={ownMethod}
            onChange={setOwnMethod}
          />
          <Segmented
            label={t.profit.currency}
            options={CURRENCIES.map((c) => ({ value: c, label: c }))}
            value={ownCurrency}
            onChange={setOwnCurrency}
          />
          <Field
            label={t.profit.totalCharged}
            value={ownAmount}
            onChangeText={setOwnAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
          <Field
            label={t.profit.passengers}
            value={ownPassengers}
            onChangeText={setOwnPassengers}
            keyboardType="number-pad"
            maxLength={2}
          />
          <Field
            label={t.profit.optionalNote}
            value={ownNote}
            onChangeText={setOwnNote}
            maxLength={120}
          />
          {ownMessage ? <Banner tone="success">{ownMessage}</Banner> : null}
          {unsentOwn.length ? (
            <Banner tone="info">
              {t.profit.unsent(unsentOwn.length, unsentOwn.map((i) => i.label).join(' · '))}
            </Banner>
          ) : null}
          <Button
            title={t.profit.saveRide}
            loading={ownBusy}
            disabled={!validOwn}
            onPress={() => void addOwn()}
          />
        </Card>
      ) : null}
      {form === 'expense' ? (
        <Card>
          <Subheading>{t.profit.addExpense}</Subheading>
          <Segmented
            label={t.profit.kind}
            options={EXPENSE_KINDS.map((k) => ({ value: k, label: t.expenseKind[k] }))}
            value={kind}
            onChange={setKind}
          />
          <Segmented
            label={t.profit.currency}
            options={CURRENCIES.map((c) => ({ value: c, label: c }))}
            value={currency}
            onChange={setCurrency}
          />
          <Field
            label={t.profit.amount}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
          <Field
            label={t.profit.optionalNote}
            value={note}
            onChangeText={setNote}
            maxLength={120}
          />
          {(trips.data ?? []).length ? (
            <>
              <Segmented
                label={t.profit.whichTrip}
                options={[
                  { value: 'none', label: t.profit.none },
                  ...(trips.data ?? []).map((trip) => ({
                    value: trip.id,
                    label: tripPickerLabel(trip, locale),
                  })),
                ]}
                value={tripId}
                onChange={setTripId}
              />
              {tripId !== 'none' ? (
                <>
                  <Segmented
                    label={t.profit.companySeesIt}
                    options={[
                      { value: 'no', label: t.profit.onlyMe },
                      { value: 'yes', label: t.profit.shareIt },
                    ]}
                    value={share}
                    onChange={setShare}
                  />
                  <Body muted>{t.profit.shareHint}</Body>
                </>
              ) : null}
            </>
          ) : null}
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            title={t.profit.saveExpense}
            loading={busy}
            disabled={!validAmount}
            onPress={() => void add()}
          />
        </Card>
      ) : null}

      {(data?.byCurrency ?? []).map((f) => {
        const sources = incomeSources(f);
        return sources.length ? (
          <Card key={`sources-${f.currency}`}>
            <Subheading>{t.profit.sources(f.currency)}</Subheading>
            <HBarList
              rows={sources.map((x) => ({
                label: t.profit.source[x.source],
                value: Number(x.amount),
                text: money(x.amount, f.currency),
              }))}
            />
          </Card>
        ) : null;
      })}
      {CURRENCIES.map((currency) => {
        const rows = (data?.expensesByKind ?? []).filter((e) => e.currency === currency);
        return rows.length ? (
          <Card key={`spent-${currency}`}>
            <Subheading>{t.profit.spentOn(currency)}</Subheading>
            <HBarList
              rows={[...rows]
                .sort((x, y) => Number(y.amount) - Number(x.amount))
                .map((e) => ({
                  label: t.expenseKind[e.kind],
                  value: Number(e.amount),
                  text: money(e.amount, e.currency),
                }))}
            />
          </Card>
        ) : null;
      })}

      {tripCosts.length ? (
        <Card>
          <Subheading>{t.profit.tripCosts}</Subheading>
          {tripCosts.map((cost) => (
            <Body key={cost.trip.id}>
              {tripPickerLabel(cost.trip, locale)}:{' '}
              {cost.totals.map((total) => money(total.amount, total.currency)).join(' + ')}
              {cost.shared ? t.profit.companySees : ''}
            </Body>
          ))}
        </Card>
      ) : null}

      {(data?.byCurrency ?? []).map((f) => {
        const days = daysBetween(data!.from, data!.to).map((date) => {
          const day = data!.byDay.find((d) => d.date === date && d.currency === f.currency);
          return { date, income: Number(day?.income ?? 0) };
        });
        if (!days.some((d) => d.income > 0)) return null;
        const stats = dayStats(days.map((d) => ({ date: d.date, income: String(d.income) })));
        return (
          <Card key={`chart-${f.currency}`}>
            <Subheading>{t.profit.perDay(f.currency)}</Subheading>
            <BarChart
              accessibilityLabel={t.profit.perDayLabel(f.currency)}
              bars={days.map((d) => ({
                label: d.date.slice(8, 10),
                value: d.income,
                text: money(d.income.toFixed(2), f.currency),
              }))}
            />
            {stats ? (
              <>
                <Body muted>
                  {t.profit.bestDay(
                    stats.best.date.slice(5).replace('-', '/'),
                    money(stats.best.income.toFixed(2), f.currency),
                  )}
                </Body>
                <Body muted>
                  {t.profit.averageDay(money(stats.average.toFixed(2), f.currency), stats.active)}
                </Body>
              </>
            ) : null}
          </Card>
        );
      })}

      {(data?.ownByMethod ?? []).length ? (
        <Card>
          <Subheading>{t.profit.ownByMethod}</Subheading>
          {CURRENCIES.map((currency) => {
            const rows = data!.ownByMethod.filter((m) => m.currency === currency);
            return rows.length ? (
              <View key={currency} style={{ gap: 8 }}>
                <Body muted>{currency}</Body>
                <HBarList
                  rows={rows
                    .sort((a, b) => Number(b.amount) - Number(a.amount))
                    .map((m) => ({
                      label: `${t.ownMethod[m.method]} (${m.count})`,
                      value: Number(m.amount),
                      text: money(m.amount, m.currency),
                    }))}
                />
              </View>
            ) : null;
          })}
        </Card>
      ) : null}

      {(data?.ownRides ?? []).length ? (
        <Card>
          <Subheading>{t.profit.myOwnRides}</Subheading>
          {(showAllRides ? data!.ownRides : data!.ownRides.slice(0, 5)).map((r) => (
            <Card key={r.id}>
              <Body>
                {t.ownMode[r.mode]} · {money(r.amount, r.currency)} · {t.ownMethod[r.paymentMethod]}
              </Body>
              <Body muted>
                {r.occurredOn} · {t.profit.passengerCount(r.passengers)}
                {r.note ? ` · ${r.note}` : ''}
              </Body>
              <Button
                variant="link"
                title={t.profit.delete}
                onPress={() => confirmDelete(() => removeOwn(r.id))}
              />
            </Card>
          ))}
          {data!.ownRides.length > 5 ? (
            <Button
              variant="link"
              title={showAllRides ? t.profit.showLess : t.profit.showAll(data!.ownRides.length)}
              onPress={() => setShowAllRides(!showAllRides)}
            />
          ) : null}
        </Card>
      ) : null}

      {(data?.expenses ?? []).length ? (
        <Card>
          <Subheading>{t.profit.myExpenses}</Subheading>
          {(showAllExpenses ? data!.expenses : data!.expenses.slice(0, 5)).map((e) => (
            <Card key={e.id}>
              <Body>
                {t.expenseKind[e.kind]} · {money(e.amount, e.currency)}
              </Body>
              <Body muted>
                {e.spentOn}
                {e.note ? ` · ${e.note}` : ''}
              </Body>
              {e.trip ? (
                <Body muted>
                  {tripPickerLabel(e.trip, locale)} ·{' '}
                  {e.sharedWithOrganization ? t.profit.sharedYes : t.profit.sharedNo}
                </Body>
              ) : null}
              {e.trip ? (
                <Button
                  variant="link"
                  title={
                    e.sharedWithOrganization ? t.profit.stopSharing : t.profit.shareWithCompany
                  }
                  onPress={() => void setSharing(e.id, !e.sharedWithOrganization)}
                />
              ) : null}
              <Row>
                <Button variant="link" title={t.profit.repeat} onPress={() => repeatExpense(e)} />
                <Button
                  variant="link"
                  title={t.profit.delete}
                  onPress={() => confirmDelete(() => remove(e.id))}
                />
              </Row>
            </Card>
          ))}
          {data!.expenses.length > 5 ? (
            <Button
              variant="link"
              title={showAllExpenses ? t.profit.showLess : t.profit.showAll(data!.expenses.length)}
              onPress={() => setShowAllExpenses(!showAllExpenses)}
            />
          ) : null}
        </Card>
      ) : null}
      <Button
        variant="secondary"
        title={t.profit.seeEarnings}
        onPress={() => router.push('/earnings')}
      />
    </Screen>
  );
}
