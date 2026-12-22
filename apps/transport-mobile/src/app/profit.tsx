import {
  Banner,
  Body,
  Button,
  Card,
  Field,
  Heading,
  Hero,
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
  type OwnRideMethod,
  type OwnRideMode,
  type ProfitSummary,
} from '@vtp/shared-types';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { noSignal, withTimeout } from '@/lib/no-signal';
import { newClientId } from '@/lib/outbox';
import { enqueue, useOutbox } from '@/lib/outbox-store';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

type Period = 'week' | 'month';

/** "My profit" (ADR-075): what the app paid, the cash recorded, minus the driver's own expenses. */
export default function Profit() {
  const { api } = useAuth();
  const user = useCurrentUser();
  const outbox = useOutbox();
  const [period, setPeriod] = useState<Period>('week');
  const to = todayInVenezuela();
  const from = addDaysIso(to, period === 'week' ? -6 : -29);
  const profit = useApi<ProfitSummary>(`/me/profit?from=${from}&to=${to}`);
  const { reload } = profit;
  useRefreshOnFocus(reload);

  const [kind, setKind] = useState<ExpenseKind>('fuel');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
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
        },
      });
      setAmount('');
      setNote('');
      await reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Rides done outside the platform (ADR-197): private books, also without signal.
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

  const data = profit.data;
  const validAmount =
    /^\d{1,10}([.,]\d{1,2})?$/.test(amount.trim()) && Number(amount.replace(',', '.')) > 0;
  return (
    <Screen refreshControl={<RefreshControl refreshing={profit.loading} onRefresh={reload} />}>
      <Hero title="Mi ganancia" />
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

      {(data?.ownByMethod ?? []).length ? (
        <Card>
          <Subheading>Tus carreras por tu cuenta, según cómo te pagaron</Subheading>
          {data!.ownByMethod.map((m) => (
            <Body key={`${m.method}:${m.currency}`}>
              {OWN_RIDE_METHOD_LABELS[m.method]}: {formatPaymentAmount(m.amount, m.currency)} (
              {m.count})
            </Body>
          ))}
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
              <Button variant="link" title="Borrar" onPress={() => void remove(e.id)} />
            </Card>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
