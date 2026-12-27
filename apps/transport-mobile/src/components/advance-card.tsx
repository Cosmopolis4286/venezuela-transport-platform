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
  ADVANCE_STATUS_LABELS,
  formatPaymentAmount,
  PAYMENT_ACCOUNT_FIELDS,
  type AdvanceBlock,
  type DriverAdvance,
  type MyAdvances,
} from '@vtp/shared-types';
import { useState } from 'react';

const money = (amount: string) => formatPaymentAmount(amount, 'USD');

const BLOCKED: Record<AdvanceBlock, string> = {
  no_level: 'Todavía no tienes un nivel.',
  level_without_advance: 'Tu nivel no da adelantos. Sube de nivel para pedirlos.',
  held: 'Mientras estés retenido en el primer nivel (pagos atrasados, documentos vencidos o pausa) no puedes pedir un adelanto.',
  open_advance: '',
  no_payout_account:
    'Primero registra dónde cobrar en Mis cobros: ahí te transferimos el adelanto.',
};

/**
 * Advances for independent drivers on a financing level (ADR-310). It renders nothing for anyone
 * else, nor while the administrator has financing off (the API answers 404). The advance is repaid
 * with a share of the weekly payouts; this card also lets the driver report a payment by hand.
 */
export function AdvanceCard() {
  const { api } = useAuth();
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
      <Subheading>Adelanto</Subheading>
      {open ? <OpenAdvance advance={open} /> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {!open && data.blocked && BLOCKED[data.blocked] ? (
        <Body muted>{BLOCKED[data.blocked]}</Body>
      ) : null}
      {!open && !data.blocked ? (
        <>
          <Body>
            Puedes pedir hasta {money(data.limit)}. Lo devuelves con el {data.weeklyPercent} % de
            tus pagos semanales y, si no alcanza, con un pago que reportas aquí. Finanzas lo revisa.
          </Body>
          <Field
            label="Monto (USD)"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
          />
          <Field
            label="Para qué lo necesitas (opcional)"
            value={note}
            onChangeText={setNote}
            maxLength={200}
          />
          <Button
            title="Pedir adelanto"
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
          title="Cancelar la solicitud"
          loading={busy}
          onPress={() => void call(`/me/advances/${open.id}`, { method: 'DELETE' })}
        />
      ) : null}
      {open?.status === 'sent' ? (
        open.report?.status === 'reported' ? (
          <Banner tone="info">
            Reportaste {money(open.report.amount)} (operación {open.report.reference}). Lo estamos
            verificando.
          </Banner>
        ) : (
          <>
            {open.report?.status === 'rejected' ? (
              <Banner tone="error">
                No confirmamos tu pago anterior: {open.report.rejectionReason}
              </Banner>
            ) : null}
            {data.accounts[0] ? (
              <>
                <Body muted>Para pagar por USDT:</Body>
                {PAYMENT_ACCOUNT_FIELDS.usdt.map((field) => (
                  <Body key={field.key} selectable>
                    {field.label}: {data.accounts[0]!.fields[field.key]}
                  </Body>
                ))}
                <Field
                  label="Monto que pagaste (USD)"
                  value={payAmount}
                  onChangeText={setPayAmount}
                  keyboardType="decimal-pad"
                />
                <Field
                  label="Número de operación"
                  value={reference}
                  onChangeText={setReference}
                  autoCapitalize="characters"
                  maxLength={100}
                />
                <Button
                  title="Ya pagué"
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
              <Body muted>
                Se descuenta de tus pagos semanales. Si quieres pagarlo antes, escríbenos.
              </Body>
            )}
          </>
        )
      ) : null}
      {data.history.slice(0, 3).map((advance) => (
        <Row key={advance.id}>
          <Body muted>
            {money(advance.amount)} · {new Date(advance.createdAt).toLocaleDateString('es-VE')}
          </Body>
          <Badge
            label={ADVANCE_STATUS_LABELS[advance.status]}
            tone={advance.status === 'repaid' ? 'success' : 'neutral'}
          />
        </Row>
      ))}
    </Card>
  );
}

function OpenAdvance({ advance }: { advance: DriverAdvance }) {
  return (
    <>
      <Row>
        <Body>{money(advance.amount)}</Body>
        <Badge label={ADVANCE_STATUS_LABELS[advance.status]} tone="warning" />
      </Row>
      {advance.status === 'sent' ? (
        <Body>
          Devuelto {money(advance.repaid)} · te falta {money(advance.outstanding)}
        </Body>
      ) : null}
      {advance.status === 'requested' ? (
        <Body muted>Finanzas está revisando tu solicitud.</Body>
      ) : null}
      {advance.status === 'approved' ? (
        <Body muted>Aprobado: te lo transferimos en breve a la cuenta de Mis cobros.</Body>
      ) : null}
    </>
  );
}
