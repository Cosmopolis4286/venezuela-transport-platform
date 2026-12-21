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
import {
  formatPaymentAmount,
  TRIP_CLOSURE_DISCREPANCY_LABELS,
  type TripClosure,
} from '@vtp/shared-types';
import { useState } from 'react';
import { View } from 'react-native';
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
  const [typed, setTyped] = useState({ USD: '', VES: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closure, setClosure] = useState<TripClosure | null>(null);

  const close = async () => {
    const declared = declaredCash(typed);
    if (!declared) {
      setError('Escribe solo números, con hasta 2 decimales.');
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
      <Subheading>Cierre de caja</Subheading>
      {closure ? (
        <>
          <Badge
            label={
              closure.status === 'balanced' ? 'Cuadra' : 'Hay diferencias: la línea las revisará'
            }
            tone={closure.status === 'balanced' ? 'success' : 'warning'}
          />
          <Body muted>
            Pasajeros: {closure.manifest.boarded} abordaron de {closure.manifest.passengers}.
          </Body>
          {closure.expectedCash.map((c) => (
            <Row key={c.currency}>
              <Body>Esperado: {formatPaymentAmount(c.amount, c.currency)}</Body>
            </Row>
          ))}
          {closure.discrepancies.map((d) => (
            <View key={`${d.kind}-${d.currency ?? ''}`}>
              <Banner tone="warning">
                {TRIP_CLOSURE_DISCREPANCY_LABELS[d.kind]}
                {d.amount && d.currency ? `: ${formatPaymentAmount(d.amount, d.currency)}` : ''}
                {d.count ? `: ${d.count}` : ''}
              </Banner>
            </View>
          ))}
        </>
      ) : (
        <>
          <Body muted>
            Cuando termines, di cuánto efectivo tienes de este viaje. Solo se cierra una vez.
          </Body>
          <Field
            label="Efectivo en dólares (US$)"
            value={typed.USD}
            onChangeText={(USD) => setTyped((t) => ({ ...t, USD }))}
            keyboardType="decimal-pad"
            placeholder="0"
          />
          <Field
            label="Efectivo en bolívares (Bs.)"
            value={typed.VES}
            onChangeText={(VES) => setTyped((t) => ({ ...t, VES }))}
            keyboardType="decimal-pad"
            placeholder="0"
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button title="Cerrar viaje" loading={busy} onPress={() => void close()} />
        </>
      )}
    </Card>
  );
}
