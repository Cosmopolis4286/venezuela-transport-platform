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
  userMessage,
} from '@vtp/mobile-core';
import {
  addDaysIso,
  CURRENCIES,
  EXPENSE_KIND_LABELS,
  EXPENSE_KINDS,
  formatPaymentAmount,
  todayInVenezuela,
  type Currency,
  type ExpenseKind,
  type ExpenseTrip,
  type ProfitSummary,
} from '@vtp/shared-types';
import { useState } from 'react';
import { RefreshControl } from 'react-native';
import { costsByTrip, tripPickerLabel } from '@/lib/trip-costs';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

type Period = 'week' | 'month';

/** "My profit" (ADR-075): what the app paid, the cash recorded, minus the driver's own expenses. */
export default function Profit() {
  const { api } = useAuth();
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
            Ganado con la app {formatPaymentAmount(f.appEarned, f.currency)} · efectivo{' '}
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
