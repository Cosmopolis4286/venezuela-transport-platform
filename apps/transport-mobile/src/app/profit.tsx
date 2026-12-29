import {
  Banner,
  BarChart,
  Body,
  Button,
  Card,
  Field,
  Heading,
  HBarList,
  PageTitle,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import {
  addDaysIso,
  CURRENCIES,
  EXPENSE_KIND_LABELS,
  EXPENSE_KINDS,
  formatPaymentAmount,
  OWN_RIDE_METHOD_LABELS,
  OWN_RIDE_METHODS,
  OWN_RIDE_MODE_LABELS,
  OWN_RIDE_MODES,
  todayInVenezuela,
  type Currency,
  type ExpenseKind,
  type ExpenseTrip,
  type OwnRideMethod,
  type OwnRideMode,
  type ProfitSummary,
} from '@vtp/shared-types';
import { useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { costsByTrip, tripPickerLabel } from '@/lib/trip-costs';
import { noSignal, withTimeout } from '@/lib/no-signal';
import { newClientId } from '@/lib/outbox';
import { enqueue, useOutbox } from '@/lib/outbox-store';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

type Period = 'week' | 'month';

/** "My profit" (ADR-075): what the app paid, the cash recorded, minus the driver's own expenses. */
/** Every day from `from` to `to`, oldest first (a range of at most 30 days). */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let date = from; date <= to && days.length < 62; date = addDaysIso(date, 1)) days.push(date);
  return days;
}

export default function Profit() {
  const { api } = useAuth();
  const user = useCurrentUser();
  const outbox = useOutbox();
  const [period, setPeriod] = useState<Period>('week');
  const to = todayInVenezuela();
  const from = addDaysIso(to, period === 'week' ? -6 : -29);
  const profit = useApi<ProfitSummary>(`/me/profit?from=${from}&to=${to}`);
  const trips = useApi<ExpenseTrip[]>('/me/expenses/trips');
  const { reload } = profit;
  const reloadTrips = trips.reload;
  useRefreshOnFocus(async () => {
    await Promise.all([reload(), reloadTrips()]);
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
      setOwnMessage('Anotada en tus cuentas.');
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
          label: `${OWN_RIDE_MODE_LABELS[ownMode]} · ${formatPaymentAmount(body.amount, ownCurrency)}`,
        });
        setOwnMessage('Guardada sin señal. Se enviará sola cuando vuelva.');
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
      <PageTitle title="Mi ganancia" />
      <Body muted>
        Lo que te pagó la plataforma y lo que cobraste en efectivo, menos tus gastos. Solo tú lo
        ves.
      </Body>
      <Segmented
        options={[
          { value: 'week', label: '7 días' },
          { value: 'month', label: '30 días' },
        ]}
        value={period}
        onChange={setPeriod}
      />
      {profit.error ? <Banner tone="error">{userMessage(profit.error)}</Banner> : null}
      {data && data.byCurrency.length === 0 ? (
        <Body muted>Todavía no hay movimientos en estos días. Anota tu primer gasto abajo.</Body>
      ) : null}
      {(data?.byCurrency ?? []).map((f) => (
        <Card key={f.currency}>
          <Subheading>Te quedó ({f.currency})</Subheading>
          <Heading>{formatPaymentAmount(f.net, f.currency)}</Heading>
          <Body muted>
            Con la plataforma {formatPaymentAmount(f.appEarned, f.currency)} · por tu cuenta{' '}
            {formatPaymentAmount(f.own, f.currency)} · efectivo anotado{' '}
            {formatPaymentAmount(f.cash, f.currency)} · gastos{' '}
            {formatPaymentAmount(f.expenses, f.currency)}
          </Body>
        </Card>
      ))}
      {(data?.expensesByKind ?? []).length ? (
        <Card>
          <Subheading>En qué gastaste</Subheading>
          {data!.expensesByKind.map((e) => (
            <Body key={`${e.kind}:${e.currency}`}>
              {EXPENSE_KIND_LABELS[e.kind]}: {formatPaymentAmount(e.amount, e.currency)}
            </Body>
          ))}
        </Card>
      ) : null}

      {tripCosts.length ? (
        <Card>
          <Subheading>Lo que te costó cada viaje</Subheading>
          {tripCosts.map((cost) => (
            <Body key={cost.trip.id}>
              {tripPickerLabel(cost.trip)}:{' '}
              {cost.totals.map((t) => formatPaymentAmount(t.amount, t.currency)).join(' + ')}
              {cost.shared ? ' · la empresa ve parte de esto' : ''}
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
        return (
          <Card key={`chart-${f.currency}`}>
            <Subheading>Lo que entró cada día ({f.currency})</Subheading>
            <BarChart
              accessibilityLabel={`Ingresos por día en ${f.currency}`}
              bars={days.map((d) => ({
                label: d.date.slice(8, 10),
                value: d.income,
                text: formatPaymentAmount(d.income.toFixed(2), f.currency),
              }))}
            />
          </Card>
        );
      })}

      {(data?.ownByMethod ?? []).length ? (
        <Card>
          <Subheading>Tus carreras por tu cuenta, según cómo te pagaron</Subheading>
          {CURRENCIES.map((currency) => {
            const rows = data!.ownByMethod.filter((m) => m.currency === currency);
            return rows.length ? (
              <View key={currency} style={{ gap: 8 }}>
                <Body muted>{currency}</Body>
                <HBarList
                  rows={rows
                    .sort((a, b) => Number(b.amount) - Number(a.amount))
                    .map((m) => ({
                      label: `${OWN_RIDE_METHOD_LABELS[m.method]} (${m.count})`,
                      value: Number(m.amount),
                      text: formatPaymentAmount(m.amount, m.currency),
                    }))}
                />
              </View>
            ) : null;
          })}
        </Card>
      ) : null}

      <Card>
        <Subheading>Anotar una carrera por mi cuenta</Subheading>
        <Body muted>
          Para llevar todas tus cuentas aquí aunque la venta no sea por la plataforma. Es solo tuyo:
          no cuenta para tu nivel, tu reputación ni lo ve tu línea. Funciona sin señal.
        </Body>
        <Segmented
          label="Servicio"
          options={OWN_RIDE_MODES.map((m) => ({ value: m, label: OWN_RIDE_MODE_LABELS[m] }))}
          value={ownMode}
          onChange={setOwnMode}
        />
        <Segmented
          label="Cómo te pagaron"
          options={OWN_RIDE_METHODS.map((m) => ({ value: m, label: OWN_RIDE_METHOD_LABELS[m] }))}
          value={ownMethod}
          onChange={setOwnMethod}
        />
        <Segmented
          label="Moneda"
          options={CURRENCIES.map((c) => ({ value: c, label: c }))}
          value={ownCurrency}
          onChange={setOwnCurrency}
        />
        <Field
          label="Total cobrado"
          value={ownAmount}
          onChangeText={setOwnAmount}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
        <Field
          label="Pasajeros"
          value={ownPassengers}
          onChangeText={setOwnPassengers}
          keyboardType="number-pad"
          maxLength={2}
        />
        <Field label="Nota (opcional)" value={ownNote} onChangeText={setOwnNote} maxLength={120} />
        {ownMessage ? <Banner tone="success">{ownMessage}</Banner> : null}
        {unsentOwn.length ? (
          <Banner tone="info">
            {unsentOwn.length} sin enviar: {unsentOwn.map((i) => i.label).join(' · ')}
          </Banner>
        ) : null}
        <Button
          title="Guardar carrera"
          loading={ownBusy}
          disabled={!validOwn}
          onPress={() => void addOwn()}
        />
      </Card>

      {(data?.ownRides ?? []).length ? (
        <Card>
          <Subheading>Mis carreras por mi cuenta</Subheading>
          {data!.ownRides.map((r) => (
            <Card key={r.id}>
              <Body>
                {OWN_RIDE_MODE_LABELS[r.mode]} · {formatPaymentAmount(r.amount, r.currency)} ·{' '}
                {OWN_RIDE_METHOD_LABELS[r.paymentMethod]}
              </Body>
              <Body muted>
                {r.occurredOn} · {r.passengers} pasajero{r.passengers === 1 ? '' : 's'}
                {r.note ? ` · ${r.note}` : ''}
              </Body>
              <Button variant="link" title="Borrar" onPress={() => void removeOwn(r.id)} />
            </Card>
          ))}
        </Card>
      ) : null}

      <Card>
        <Subheading>Anotar un gasto</Subheading>
        <Segmented
          label="Tipo"
          options={EXPENSE_KINDS.map((k) => ({ value: k, label: EXPENSE_KIND_LABELS[k] }))}
          value={kind}
          onChange={setKind}
        />
        <Segmented
          label="Moneda"
          options={CURRENCIES.map((c) => ({ value: c, label: c }))}
          value={currency}
          onChange={setCurrency}
        />
        <Field
          label="Monto"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />
        <Field label="Nota (opcional)" value={note} onChangeText={setNote} maxLength={120} />
        {(trips.data ?? []).length ? (
          <>
            <Segmented
              label="¿De qué viaje es? (opcional)"
              options={[
                { value: 'none', label: 'Ninguno' },
                ...(trips.data ?? []).map((t) => ({ value: t.id, label: tripPickerLabel(t) })),
              ]}
              value={tripId}
              onChange={setTripId}
            />
            {tripId !== 'none' ? (
              <>
                <Segmented
                  label="¿Lo ve tu empresa?"
                  options={[
                    { value: 'no', label: 'No, solo yo' },
                    { value: 'yes', label: 'Sí, compartirlo' },
                  ]}
                  value={share}
                  onChange={setShare}
                />
                <Body muted>
                  Si lo compartes, la empresa de ese viaje ve este gasto para saber cuánto cuesta el
                  viaje. Tú decides gasto por gasto y puedes dejar de compartirlo después.
                </Body>
              </>
            ) : null}
          </>
        ) : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Button
          title="Guardar gasto"
          loading={busy}
          disabled={!validAmount}
          onPress={() => void add()}
        />
      </Card>

      {(data?.expenses ?? []).length ? (
        <Card>
          <Subheading>Mis gastos</Subheading>
          {data!.expenses.map((e) => (
            <Card key={e.id}>
              <Body>
                {EXPENSE_KIND_LABELS[e.kind]} · {formatPaymentAmount(e.amount, e.currency)}
              </Body>
              <Body muted>
                {e.spentOn}
                {e.note ? ` · ${e.note}` : ''}
              </Body>
              {e.trip ? (
                <Body muted>
                  {tripPickerLabel(e.trip)} ·{' '}
                  {e.sharedWithOrganization ? 'Lo ve tu empresa' : 'Solo tú lo ves'}
                </Body>
              ) : null}
              {e.trip ? (
                <Button
                  variant="link"
                  title={
                    e.sharedWithOrganization ? 'Dejar de compartir' : 'Compartir con mi empresa'
                  }
                  onPress={() => void setSharing(e.id, !e.sharedWithOrganization)}
                />
              ) : null}
              <Button variant="link" title="Borrar" onPress={() => void remove(e.id)} />
            </Card>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
