import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Field,
  Row,
  Subheading,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import { formatPaymentAmount, type TripClosure } from '@vtp/shared-types';
import { useState } from 'react';
import { View } from 'react-native';
import { useT } from '@/i18n/use-t';
import { declaredCash } from './trip-closing';

/**
 * "Cerrar viaje" (ADR-186): after the trip left, the driver says how much cash they hold. The API
 * compares it with the cash reservations and cash sales it knows and answers what does not match.
 */
export function TripClosingCard({
  organizationId,
  tripId,
}: {
  organizationId: string;
  tripId: string;
}) {
  const { api } = useAuth();
  const { t, locale } = useT();
  const [typed, setTyped] = useState({ USD: '', VES: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closure, setClosure] = useState<TripClosure | null>(null);

  const close = async () => {
    const declared = declaredCash(typed);
    if (!declared) {
      setError(t.driverCards.closingOnlyNumbers);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setClosure(
        await api.request<TripClosure>(
          `/organizations/${organizationId}/trips/${encodeURIComponent(tripId)}/close`,
          { body: { declaredCash: declared } },
        ),
      );
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.driverCards.closingTitle}</Subheading>
      {closure ? (
        <>
          <Badge
            label={
              closure.status === 'balanced' ? t.driverCards.balanced : t.driverCards.differences
            }
            tone={closure.status === 'balanced' ? 'success' : 'warning'}
          />
          <Body muted>
            {t.driverCards.boardedOf(closure.manifest.boarded, closure.manifest.passengers)}
          </Body>
          {closure.expectedCash.map((c) => (
            <Row key={c.currency}>
              <Body>
                {t.driverCards.expected(formatPaymentAmount(c.amount, c.currency, locale))}
              </Body>
            </Row>
          ))}
          {closure.discrepancies.map((d) => (
            <View key={`${d.kind}-${d.currency ?? ''}`}>
              <Banner tone="warning">
                {t.driverCards.discrepancy[d.kind]}
                {d.amount && d.currency
                  ? `: ${formatPaymentAmount(d.amount, d.currency, locale)}`
                  : ''}
                {d.count ? `: ${d.count}` : ''}
              </Banner>
            </View>
          ))}
        </>
      ) : (
        <>
          <Body muted>{t.driverCards.closingHint}</Body>
          <Field
            label={t.driverCards.cashUsd}
            value={typed.USD}
            onChangeText={(USD) => setTyped((now) => ({ ...now, USD }))}
            keyboardType="decimal-pad"
            placeholder="0"
          />
          <Field
            label={t.driverCards.cashVes}
            value={typed.VES}
            onChangeText={(VES) => setTyped((now) => ({ ...now, VES }))}
            keyboardType="decimal-pad"
            placeholder="0"
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button title={t.driverCards.closeTrip} loading={busy} onPress={() => void close()} />
        </>
      )}
    </Card>
  );
}
