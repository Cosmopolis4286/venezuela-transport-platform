import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  EmptyState,
  Field,
  LoadError,
  Notice,
  PageTitle,
  Screen,
  Segmented,
  SkeletonCard,
  spacing,
  Subheading,
  Text,
  useApi,
  useAuth,
  useColors,
  userMessage,
} from '@vtp/mobile-core';
import {
  DRIVER_DEBT_LIMIT,
  DRIVER_PAYOUT_MINIMUM,
  formatPaymentAmount,
  INTL_LOCALES,
  PAYMENT_ACCOUNT_FIELDS,
  PAYOUT_ACCOUNT_HOLD_HOURS,
  PAYOUT_METHODS,
  type DriverDebt,
  type DriverDebtReceipt,
  type DriverEarnings,
  type DriverMovement,
  type PaymentMethod,
  type DriverPayoutAccount,
} from '@vtp/shared-types';
import { useCallback, useState } from 'react';
import { router } from 'expo-router';
import { RefreshControl, Share, View } from 'react-native';
import { useT } from '@/i18n/use-t';
import {
  balanceTotals,
  debtUse,
  maskAccount,
  missingForPayout,
  nextPayoutDay,
} from '@/lib/earnings';
import { documentForm, pickDocument } from '@/lib/upload';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

/**
 * Paying a commission debt (ADR-046): the platform's accounts for its currency, and the form to
 * report the transfer. Finance confirms it; until then it shows as being checked.
 */
/** A confirmed commission payment: the proof the driver can share (ADR-143). */
function Receipt({ receipt }: { receipt: DriverDebtReceipt }) {
  const { t, locale } = useT();
  const when = new Date(receipt.confirmedAt).toLocaleDateString(INTL_LOCALES[locale]);
  const amount = formatPaymentAmount(receipt.amount, receipt.currency, locale);
  const share = () =>
    void Share.share({
      message: t.earnings.receiptShare(receipt.code, receipt.line, amount, receipt.reference, when),
    });
  return (
    <Card>
      <Subheading>{receipt.code}</Subheading>
      <Body>
        {amount} · {receipt.line}
      </Body>
      <Body muted>{t.earnings.receiptDetail(receipt.reference, when)}</Body>
      <Button variant="link" title={t.earnings.shareReceipt} onPress={share} />
    </Card>
  );
}

function PayDebt({ debt, onReported }: { debt: DriverDebt; onReported: () => void }) {
  const { api } = useAuth();
  const { t, shared, locale } = useT();
  const [method, setMethod] = useState<PaymentMethod | null>(debt.accounts[0]?.method ?? null);
  const [amount, setAmount] = useState(debt.amount);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const account = debt.accounts.find((a) => a.method === method);
  const waiting = debt.report?.status === 'reported';

  /** The proof of the transfer: a photo or PDF, so finance can verify it faster (ADR-162). */
  const attach = async () => {
    setError(null);
    const asset = await pickDocument();
    if (!asset) return;
    setBusy(true);
    try {
      await api.request(`/me/debt-payments/${debt.report!.id}/receipt`, {
        method: 'PUT',
        form: documentForm(asset, undefined),
      });
      onReported();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request('/me/debt-payments', {
        method: 'POST',
        body: {
          organizationId: debt.organization.id,
          currency: debt.currency,
          amount: amount.replace(',', '.'),
          method,
          reference: reference.trim(),
        },
      });
      setReference('');
      onReported();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.earnings.payDebt(debt.organization.name)}</Subheading>
      <Body>{t.earnings.youOwe(formatPaymentAmount(debt.amount, debt.currency, locale))}</Body>
      {waiting ? (
        <Banner tone="info">
          {t.earnings.reported(
            formatPaymentAmount(debt.report!.amount, debt.currency, locale),
            debt.report!.reference,
            debt.report!.hasReceipt,
          )}
        </Banner>
      ) : null}
      {waiting ? (
        <>
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            variant="secondary"
            title={debt.report!.hasReceipt ? t.earnings.changeProof : t.earnings.attachProof}
            onPress={() => void attach()}
            loading={busy}
          />
        </>
      ) : null}
      {waiting ? null : (
        <>
          {debt.report?.status === 'rejected' ? (
            <Banner tone="error">{t.earnings.notConfirmed(debt.report.rejectionReason)}</Banner>
          ) : null}
          {debt.accounts.length === 0 ? (
            <Body muted>{t.earnings.noAccount}</Body>
          ) : (
            <>
              <Segmented
                label={t.earnings.payBy}
                options={debt.accounts.map((a) => ({
                  value: a.method,
                  label: shared.paymentMethod[a.method],
                }))}
                value={method ?? debt.accounts[0]!.method}
                onChange={setMethod}
              />
              {account
                ? PAYMENT_ACCOUNT_FIELDS[account.method].map((field) => (
                    <Body key={field.key} selectable>
                      {field.label}: {account.fields[field.key]}
                    </Body>
                  ))
                : null}
              <Field
                label={t.earnings.amountPaid}
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
              />
              <Field
                label={t.earnings.reference}
                value={reference}
                onChangeText={setReference}
                autoCapitalize="characters"
                maxLength={100}
              />
              {error ? <Banner tone="error">{error}</Banner> : null}
              <Button
                title={t.earnings.paid}
                size="large"
                loading={busy}
                disabled={reference.trim().length < 3 || !account}
                onPress={() => void send()}
              />
            </>
          )}
        </>
      )}
    </Card>
  );
}

const EMPTY: DriverPayoutAccount = {
  method: 'pago_movil',
  bank: '',
  account: '',
  holderId: '',
  holderName: '',
};

const CURRENCIES = ['USD', 'VES'] as const;

const PAGE = 20;

/** The latest movements of the balance, a page at a time (ADR-395). */
function Movements() {
  const { api } = useAuth();
  const { t, locale } = useT();
  const colors = useColors();
  const first = useApi<DriverMovement[]>(`/me/earnings/history?limit=${PAGE}`);
  const [more, setMore] = useState<DriverMovement[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { reload } = first;
  const refresh = useCallback(() => {
    setMore([]);
    setDone(false);
    return reload();
  }, [reload]);
  useRefreshOnFocus(refresh);
  const items = [...(first.data ?? []), ...more];
  const intl = INTL_LOCALES[locale];

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const page = await api.request<DriverMovement[]>(
        `/me/earnings/history?limit=${PAGE}&before=${encodeURIComponent(items[items.length - 1]!.at)}`,
      );
      setMore([...more, ...page]);
      if (page.length < PAGE) setDone(true);
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (first.loading && !first.data) return <SkeletonCard />;
  return (
    <>
      <Subheading>{t.earnings.movementsTitle}</Subheading>
      {items.length === 0 ? <Body muted>{t.earnings.movementsEmpty}</Body> : null}
      {items.map((m) => {
        const negative = m.amount.startsWith('-');
        const sign =
          m.kind === 'payout' ? '+' : m.kind === 'debt_payment' ? '' : negative ? '−' : '+';
        const value = formatPaymentAmount(
          negative ? m.amount.slice(1) : m.amount,
          m.currency,
          locale,
        );
        const when = new Date(m.at).toLocaleString(intl, {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
        return (
          <Card key={m.id}>
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>
                  {t.earnings.kind[m.kind]}
                </Text>
                <Text style={{ color: colors.muted, fontSize: 13 }}>
                  {[m.organization.name, m.reference, when].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text
                  style={{
                    color: negative ? colors.danger : colors.text,
                    fontWeight: '800',
                    fontSize: 16,
                  }}
                >
                  {sign}
                  {value}
                </Text>
                {m.status ? (
                  <Badge
                    tone={m.status === 'pending' ? 'warning' : 'success'}
                    label={
                      m.status === 'pending' ? t.earnings.payoutPending : t.earnings.payoutSent
                    }
                  />
                ) : null}
              </View>
            </View>
          </Card>
        );
      })}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {items.length >= PAGE && !done ? (
        <Button
          variant="secondary"
          title={busy ? t.earnings.movementsLoading : t.earnings.movementsMore}
          loading={busy}
          onPress={() => void load()}
        />
      ) : null}
    </>
  );
}

/** A thin bar: how much of the debt limit is used (red when it is over). */
function DebtBar({ share }: { share: number }) {
  const colors = useColors();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}
      style={{ height: 10, borderRadius: 5, backgroundColor: colors.surface, overflow: 'hidden' }}
    >
      <View
        style={{
          width: `${Math.max(4, share * 100)}%`,
          height: '100%',
          borderRadius: 5,
          backgroundColor:
            share >= 1 ? colors.danger : share >= 0.6 ? colors.warning : colors.primary,
        }}
      />
    </View>
  );
}

/** One figure with its label, for the three numbers under each company. */
function Stat({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
      <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

/**
 * What the driver earned on routes that pay their drivers (ADR-030), and where the platform pays
 * them. Interurban routes usually pay the line instead; then there is nothing here. First what
 * matters now (what is owed to them or by them, and when the next payout is), then each company,
 * the payout account and the receipts (ADR-392).
 */
export default function EarningsScreen() {
  const { api } = useAuth();
  const { t, locale } = useT();
  const colors = useColors();
  const earnings = useApi<DriverEarnings>('/me/earnings');
  const { reload } = earnings;
  useRefreshOnFocus(reload);
  const [refreshKey, setRefreshKey] = useState(0);
  const pullToRefresh = () => {
    setRefreshKey((n) => n + 1);
    return reload();
  };
  // What the driver is typing; until then, the saved account (or an empty form).
  const [draft, setDraft] = useState<DriverPayoutAccount | null>(null);
  const [editing, setEditing] = useState(false);
  const [allReceipts, setAllReceipts] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const saved = earnings.data?.payoutAccount ?? null;
  const account = draft ?? saved ?? EMPTY;
  const update = (patch: Partial<DriverPayoutAccount>) => setDraft({ ...account, ...patch });
  const complete =
    account.bank.trim().length >= 2 &&
    account.account.trim().length >= 4 &&
    account.holderId.trim().length >= 4 &&
    account.holderName.trim().length >= 2;

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api.request('/me/payout-account', { method: 'PUT', body: account });
      setMessage({ tone: 'success', text: t.earnings.saved });
      await reload();
      setDraft(null);
      setEditing(false);
    } catch (error) {
      setMessage({ tone: 'error', text: userMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const debts = useApi<DriverDebt[]>('/me/debts');
  const receipts = useApi<DriverDebtReceipt[]>('/me/debt-receipts');
  const [now] = useState(() => Date.now());
  const balances = earnings.data?.balances ?? [];
  const commission = earnings.data?.commission ?? null;
  const intl = INTL_LOCALES[locale];
  const pct = (rate: string) => `${Number(rate).toLocaleString(intl)} %`;
  const money = (amount: string, currency: 'USD' | 'VES') =>
    formatPaymentAmount(amount, currency, locale);
  const num = (amount: number, currency: 'USD' | 'VES') => money(amount.toFixed(2), currency);
  const totals = balanceTotals(balances);
  const payoutDate = new Date(`${nextPayoutDay(now)}T12:00:00Z`).toLocaleDateString(intl, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const loading = earnings.loading && !earnings.data;
  const showForm = editing || !saved;
  const shownReceipts = allReceipts ? (receipts.data ?? []) : (receipts.data ?? []).slice(0, 3);

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={earnings.loading} onRefresh={pullToRefresh} />}
    >
      <PageTitle title={t.earnings.title} />
      {earnings.error ? (
        <LoadError onRetry={earnings.reload} loading={earnings.loading}>
          {userMessage(earnings.error)}
        </LoadError>
      ) : null}
      {loading ? (
        <>
          <SkeletonCard />
          <SkeletonCard />
        </>
      ) : null}

      {!loading && balances.length === 0 && !(debts.data ?? []).length ? (
        <EmptyState icon="wallet-outline" title={t.earnings.emptyTitle} hint={t.earnings.noSales} />
      ) : null}

      {CURRENCIES.filter((c) => totals[c].toCollect > 0 || totals[c].owed > 0).map((currency) => {
        const { toCollect, owed } = totals[currency];
        const net = toCollect - owed;
        const owing = net < 0;
        const missing = missingForPayout(toCollect, currency);
        const onItsWay = balances
          .filter((b) => b.currency === currency)
          .reduce((sum, b) => sum + Number(b.pending), 0);
        const use = commission && owing ? debtUse(-net, DRIVER_DEBT_LIMIT[currency]) : null;
        return (
          <Card key={currency}>
            <Body muted>{owing ? t.earnings.heroOwe : t.earnings.heroCollect}</Body>
            <Text
              accessibilityRole="header"
              style={{
                color: owing ? colors.danger : colors.text,
                fontSize: 34,
                fontWeight: '800',
              }}
            >
              {num(Math.abs(net), currency)}
            </Text>
            {use ? (
              <>
                <DebtBar share={use.share} />
                <Body muted>
                  {use.left > 0
                    ? t.earnings.debtLeft(num(use.left, currency))
                    : t.earnings.debtOver}
                </Body>
              </>
            ) : null}
            {!owing && net > 0 ? (
              <Body muted>
                {missing > 0
                  ? t.earnings.belowMinimum(
                      num(missing, currency),
                      money(DRIVER_PAYOUT_MINIMUM[currency], currency),
                    )
                  : t.earnings.nextPayout(payoutDate)}
              </Body>
            ) : null}
            {onItsWay > 0 ? (
              <Banner tone="info">{t.earnings.onItsWayShort(num(onItsWay, currency))}</Banner>
            ) : null}
            {!owing && net > 0 && !saved ? (
              <>
                <Banner tone="warning">{t.earnings.noAccountWarn}</Banner>
                <Button
                  title={t.earnings.addAccount}
                  onPress={() => setEditing(true)}
                  disabled={editing}
                />
              </>
            ) : null}
          </Card>
        );
      })}

      {(debts.data ?? []).map((debt) => (
        <PayDebt
          key={`${debt.organization.id}:${debt.currency}`}
          debt={debt}
          onReported={() => {
            void debts.reload();
            void reload();
          }}
        />
      ))}

      {balances.map((b) => {
        const owing = b.balance.startsWith('-');
        const clear = Number(b.balance) === 0;
        return (
          <Card key={`${b.organization.id}:${b.currency}`}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: spacing.md,
              }}
            >
              <View style={{ flex: 1 }}>
                <Subheading>{b.organization.name}</Subheading>
              </View>
              <Badge
                tone={owing ? 'danger' : clear ? 'neutral' : 'success'}
                label={
                  owing
                    ? t.earnings.statusOwe
                    : clear
                      ? t.earnings.statusClear
                      : t.earnings.statusCollect
                }
              />
            </View>
            <Text
              style={{
                color: owing ? colors.danger : colors.text,
                fontSize: 22,
                fontWeight: '800',
              }}
            >
              {money(owing ? b.balance.slice(1) : b.balance, b.currency)}
            </Text>
            <View style={{ flexDirection: 'row', gap: spacing.md }}>
              <Stat label={t.earnings.statEarned} value={money(b.earned, b.currency)} />
              <Stat
                label={t.earnings.statPaid}
                value={money((Number(b.paidOut) - Number(b.pending)).toFixed(2), b.currency)}
              />
              {b.collected !== '0.00' ? (
                <Stat label={t.earnings.statCommissions} value={money(b.collected, b.currency)} />
              ) : null}
            </View>
          </Card>
        );
      })}

      <Subheading>{t.earnings.accountTitle}</Subheading>
      {saved && !showForm ? (
        <Card>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.md,
            }}
          >
            <Badge label={t.payoutMethod[saved.method]} tone="neutral" />
            <Button
              variant="link"
              title={t.earnings.accountChange}
              onPress={() => {
                setDraft(null);
                setEditing(true);
              }}
            />
          </View>
          <Body>
            {saved.bank} · {maskAccount(saved.account)}
          </Body>
          <Body muted>
            {saved.holderName} · {saved.holderId}
          </Body>
          <Body muted>{t.earnings.accountHold(PAYOUT_ACCOUNT_HOLD_HOURS)}</Body>
        </Card>
      ) : (
        <Card>
          <Segmented
            label={t.earnings.method}
            options={PAYOUT_METHODS.map((method) => ({
              value: method,
              label: t.payoutMethod[method],
            }))}
            value={account.method}
            onChange={(method) => update({ method })}
          />
          <Field
            label={account.method === 'usdt' ? t.earnings.network : t.earnings.bank}
            value={account.bank}
            onChangeText={(bank) => update({ bank })}
            placeholder={account.method === 'usdt' ? 'TRC-20' : '0102 – Banco de Venezuela'}
          />
          <Field
            label={t.payoutAccountLabel[account.method]}
            value={account.account}
            onChangeText={(value) => update({ account: value })}
            keyboardType={account.method === 'usdt' ? 'default' : 'phone-pad'}
            autoCapitalize="none"
          />
          <Field
            label={t.earnings.holderId}
            value={account.holderId}
            onChangeText={(holderId) => update({ holderId })}
            placeholder="V-12345678"
            autoCapitalize="characters"
          />
          <Field
            label={t.earnings.holderName}
            value={account.holderName}
            onChangeText={(holderName) => update({ holderName })}
          />
          {saved ? <Body muted>{t.earnings.accountHold(PAYOUT_ACCOUNT_HOLD_HOURS)}</Body> : null}
          <Notice message={message} />
          <Button title={t.earnings.save} loading={busy} disabled={!complete} onPress={save} />
          {saved ? (
            <Button
              variant="secondary"
              title={t.earnings.accountCancel}
              onPress={() => {
                setDraft(null);
                setEditing(false);
                setMessage(null);
              }}
            />
          ) : null}
        </Card>
      )}
      {!showForm ? <Notice message={message} /> : null}

      {/* A new key remounts it, so pulling down to refresh reloads the first page too. */}
      <Movements key={refreshKey} />

      {receipts.data?.length ? (
        <>
          <Subheading>{t.earnings.receipts}</Subheading>
          {shownReceipts.map((receipt) => (
            <Receipt key={receipt.id} receipt={receipt} />
          ))}
          {receipts.data.length > 3 ? (
            <Button
              variant="link"
              title={
                allReceipts ? t.earnings.receiptsLess : t.earnings.receiptsAll(receipts.data.length)
              }
              onPress={() => setAllReceipts(!allReceipts)}
            />
          ) : null}
        </>
      ) : null}

      <Button
        variant="secondary"
        title={t.earnings.seeProfit}
        onPress={() => router.push('/profit')}
      />

      <Button variant="link" title={t.earnings.howTitle} onPress={() => setHowOpen(!howOpen)} />
      {howOpen ? (
        <Card>
          <Body>{t.earnings.intro}</Body>
          {commission ? (
            <>
              <Subheading>{t.earnings.driveWithVtp}</Subheading>
              <Body>
                {t.earnings.commission(
                  pct(commission.rate),
                  commission.next ? new Date(commission.next.from).toLocaleDateString(intl) : null,
                  commission.next ? pct(commission.next.rate) : null,
                )}
              </Body>
              <Body muted>
                {t.earnings.commissionRules(
                  money(DRIVER_PAYOUT_MINIMUM.USD, 'USD'),
                  money(DRIVER_PAYOUT_MINIMUM.VES, 'VES'),
                  money(DRIVER_DEBT_LIMIT.USD, 'USD'),
                  money(DRIVER_DEBT_LIMIT.VES, 'VES'),
                )}
              </Body>
            </>
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}
