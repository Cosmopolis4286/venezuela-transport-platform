import {
  Banner,
  Body,
  Button,
  Card,
  Field,
  Segmented,
  Subheading,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import type { OperatorTaxiRide, ReviewRequest } from '@vtp/shared-types';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';

const STARS = (['1', '2', '3', '4', '5'] as const).map((value) => ({
  value,
  label: '★'.repeat(Number(value)),
}));

/**
 * Right after finishing a ride, the driver rates the passenger (ADR-073): stars and a short
 * comment. It is one signal for other drivers, never an automatic penalty for the passenger.
 */
export function RatePassengerCard({
  ride,
  onDone,
}: {
  ride: OperatorTaxiRide;
  onDone: () => void;
}) {
  const { api } = useAuth();
  const { t } = useT();
  const [stars, setStars] = useState<(typeof STARS)[number]['value']>('5');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: ReviewRequest = { rating: Number(stars), comment: comment.trim() || undefined };
      await api.request(`/me/taxi/rides/${ride.id}/rate-passenger`, { method: 'POST', body });
      onDone();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.ratePassenger.title}</Subheading>
      <Body muted>{t.ratePassenger.body(ride.passenger.firstName)}</Body>
      <Segmented label={t.ratePassenger.stars} options={STARS} value={stars} onChange={setStars} />
      <Field
        label={t.ratePassenger.comment}
        value={comment}
        onChangeText={setComment}
        maxLength={300}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button title={t.ratePassenger.send} loading={busy} onPress={() => void send()} />
      <Button title={t.ratePassenger.notNow} variant="secondary" onPress={onDone} />
    </Card>
  );
}
