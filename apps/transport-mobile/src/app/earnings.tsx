import {
  Banner,
  Body,
  Button,
  Card,
  Field,
  LoadError,
  Notice,
  PageTitle,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import {
  DRIVER_DEBT_LIMIT,
  DRIVER_PAYOUT_MINIMUM,
  formatPaymentAmount,
  INTL_LOCALES,
  PAYMENT_ACCOUNT_FIELDS,
  PAYOUT_METHODS,
  type DriverDebt,
  type DriverDebtReceipt,
  type DriverEarnings,
  type PaymentMethod,
  type DriverPayoutAccount,
} from '@vtp/shared-types';
import { useState } from 'react';
import { RefreshControl, Share } from 'react-native';
import { useT } from '@/i18n/use-t';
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

/**
 * What the driver earned on routes that pay their drivers (ADR-030), and where the platform pays
 * them. Interurban routes usually pay the line instead; then there is nothing here.
 */
export default function EarningsScreen() {
  const { api } = useAuth();
  const { t, locale } = useT();
  const earnings = useApi<DriverEarnings>('/me/earnings');
  const { reload } = earnings;
  useRefreshOnFocus(reload);
  // What the driver is typing; until then, the saved account (or an empty form).
  const [draft, setDraft] = useState<DriverPayoutAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const account = draft ?? earnings.data?.payoutAccount ?? EMPTY;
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
    } catch (error) {
      setMessage({ tone: 'error', text: userMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const debts = useApi<DriverDebt[]>('/me/debts');
  const receipts = useApi<DriverDebtReceipt[]>('/me/debt-receipts');
  const balances = earnings.data?.balances ?? [];
  const commission = earnings.data?.commission ?? null;
  const pct = (rate: string) => `${Number(rate).toLocaleString(INTL_LOCALES[locale])} %`;
  const money = (amount: string, currency: 'USD' | 'VES') =>
    formatPaymentAmount(amount, currency, locale);
  return (
    <Screen refreshControl={<RefreshControl refreshing={earnings.loading} onRefresh={reload} />}>
      <PageTitle title={t.earnings.title} />
      <Body muted>{t.earnings.intro}</Body>
      {earnings.error ? (
        <LoadError onRetry={earnings.reload} loading={earnings.loading}>
          {userMessage(earnings.error)}
        </LoadError>
      ) : null}
      {commission ? (
        // Independent drivers (ADR-045): commission, weekly payouts and the debt limit.
        <Card>
          <Subheading>{t.earnings.driveWithVtp}</Subheading>
          <Body>
            {t.earnings.commission(
              pct(commission.rate),
              commission.next
                ? new Date(commission.next.from).toLocaleDateString(INTL_LOCALES[locale])
                : null,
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
        </Card>
      ) : null}
      {balances.length === 0 && !earnings.loading ? <Body muted>{t.earnings.noSales}</Body> : null}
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
      {balances.map((b) => (
        <Card key={`${b.organization.id}:${b.currency}`}>
          <Subheading>{b.organization.name}</Subheading>
          {b.balance.startsWith('-') ? (
            <Banner tone="warning">
              {t.earnings.youOwe(money(b.balance.slice(1), b.currency))}
            </Banner>
          ) : (
            <Body>{t.earnings.toCollect(money(b.balance, b.currency))}</Body>
          )}
          <Body muted>
            {t.earnings.earned(
              money(b.earned, b.currency),
              money((Number(b.paidOut) - Number(b.pending)).toFixed(2), b.currency),
              b.collected !== '0.00' ? money(b.collected, b.currency) : null,
            )}
          </Body>
          {b.pending !== '0.00' ? (
            <Body muted>{t.earnings.onItsWay(money(b.pending, b.currency))}</Body>
          ) : null}
        </Card>
      ))}

      {receipts.data?.length ? (
        <>
          <Subheading>{t.earnings.receipts}</Subheading>
          {receipts.data.slice(0, 10).map((receipt) => (
            <Receipt key={receipt.id} receipt={receipt} />
          ))}
        </>
      ) : null}

      <Subheading>{t.earnings.whereTitle}</Subheading>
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
      <Notice message={message} />
      <Button title={t.earnings.save} loading={busy} disabled={!complete} onPress={save} />
    </Screen>
  );
}
