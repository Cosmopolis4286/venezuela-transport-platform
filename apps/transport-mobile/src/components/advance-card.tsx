import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  Row,
  Subheading,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import {
  formatPaymentAmount,
  INTL_LOCALES,
  type Locale,
  PAYMENT_ACCOUNT_FIELDS,
  type DriverAdvance,
  type MyAdvances,
} from '@vtp/shared-types';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';

const money = (amount: string, locale: Locale) => formatPaymentAmount(amount, 'USD', locale);

/**
 * Advances for independent drivers on a financing level (ADR-311). It renders nothing for anyone
 * else, nor while the administrator has financing off (the API answers 404). The advance is repaid
 * with a share of the weekly payouts; this card also lets the driver report a payment by hand.
 */
export function AdvanceCard() {
  const { api } = useAuth();
  const { t, locale } = useT();
  const c = t.driverCards;
  const { data, reload } = useApi<MyAdvances>('/me/advances');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;
  const { open } = data;

  const call = async (path: string, init: Parameters<typeof api.request>[1]) => {
    setBusy(true);
    setError(null);
    try {
      await api.request(path, init);
      setAmount('');
      setNote('');
      setPayAmount('');
      setReference('');
      reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{c.advanceTitle}</Subheading>
      {open ? <OpenAdvance advance={open} /> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {!open && data.blocked && c.advanceBlocked[data.blocked] ? (
        <Body muted>{c.advanceBlocked[data.blocked]}</Body>
      ) : null}
      {!open && !data.blocked ? (
        <>
          <Body>{c.advanceIntro(money(data.limit, locale), data.weeklyPercent)}</Body>
          <Field
            label={c.amountUsd}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
          />
          <Field label={c.advanceNote} value={note} onChangeText={setNote} maxLength={200} />
          <Button
            title={c.askAdvance}
            loading={busy}
            disabled={!Number(amount.replace(',', '.'))}
            onPress={() =>
              void call('/me/advances', {
                method: 'POST',
                body: { amount: amount.replace(',', '.'), note: note.trim() || undefined },
              })
            }
          />
        </>
      ) : null}
      {open && (open.status === 'requested' || open.status === 'approved') ? (
        <Button
          variant="secondary"
          title={c.cancelRequest}
          loading={busy}
          onPress={() => void call(`/me/advances/${open.id}`, { method: 'DELETE' })}
        />
      ) : null}
      {open?.status === 'sent' ? (
        open.report?.status === 'reported' ? (
          <Banner tone="info">
            {c.reported(money(open.report.amount, locale), open.report.reference)}
          </Banner>
        ) : (
          <>
            {open.report?.status === 'rejected' ? (
              <Banner tone="error">{c.notConfirmed(open.report.rejectionReason)}</Banner>
            ) : null}
            {data.accounts[0] ? (
              <>
                <Body muted>{c.payUsdt}</Body>
                {PAYMENT_ACCOUNT_FIELDS.usdt.map((field) => (
                  <Body key={field.key} selectable>
                    {c.usdtField[field.key] ?? field.label}: {data.accounts[0]!.fields[field.key]}
                  </Body>
                ))}
                <Field
                  label={c.paidAmount}
                  value={payAmount}
                  onChangeText={setPayAmount}
                  keyboardType="decimal-pad"
                />
                <Field
                  label={c.operationNumber}
                  value={reference}
                  onChangeText={setReference}
                  autoCapitalize="characters"
                  maxLength={100}
                />
                <Button
                  title={c.paid}
                  loading={busy}
                  disabled={reference.trim().length < 3 || !Number(payAmount.replace(',', '.'))}
                  onPress={() =>
                    void call(`/me/advances/${open.id}/payments`, {
                      method: 'POST',
                      body: {
                        amount: payAmount.replace(',', '.'),
                        method: 'usdt',
                        reference: reference.trim(),
                      },
                    })
                  }
                />
              </>
            ) : (
              <Body muted>{c.deducted}</Body>
            )}
          </>
        )
      ) : null}
      {data.history.slice(0, 3).map((advance) => (
        <Row key={advance.id}>
          <Body muted>
            {money(advance.amount, locale)} ·{' '}
            {new Date(advance.createdAt).toLocaleDateString(INTL_LOCALES[locale])}
          </Body>
          <Badge
            label={c.advanceStatus[advance.status]}
            tone={advance.status === 'repaid' ? 'success' : 'neutral'}
          />
        </Row>
      ))}
    </Card>
  );
}

function OpenAdvance({ advance }: { advance: DriverAdvance }) {
  const { t, locale } = useT();
  const c = t.driverCards;
  return (
    <>
      <Row>
        <Body>{money(advance.amount, locale)}</Body>
        <Badge label={c.advanceStatus[advance.status]} tone="warning" />
      </Row>
      {advance.status === 'sent' ? (
        <Body>
          {c.repaidLeft(money(advance.repaid, locale), money(advance.outstanding, locale))}
        </Body>
      ) : null}
      {advance.status === 'requested' ? <Body muted>{c.reviewing}</Body> : null}
      {advance.status === 'approved' ? <Body muted>{c.approvedNote}</Body> : null}
    </>
  );
}
