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
import type { LineReviewStatus, ReviewRequest } from '@vtp/shared-types';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';

const STARS = (['1', '2', '3', '4', '5'] as const).map((value) => ({
  value,
  label: '★'.repeat(Number(value)),
}));

/**
 * "¿Cómo estuvo la línea?" (ADR-073): stars and a short comment about the company, once per ride
 * or trip. Shown only while the API says the trip can still be reviewed.
 */
export function LineReviewCard({
  path,
  line,
  status,
  onDone,
}: {
  /** `POST` target: `/me/taxi-rides/:id/line-review` or `/me/bookings/:id/review`. */
  path: string;
  line: string;
  status: LineReviewStatus;
  onDone: () => void;
}) {
  const { api } = useAuth();
  const { t } = useT();
  const [stars, setStars] = useState<(typeof STARS)[number]['value']>('5');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status.rating) {
    return (
      <Card>
        <Body>{t.reviews.thanks(status.rating)}</Body>
      </Card>
    );
  }
  if (!status.canReview) return null;

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: ReviewRequest = { rating: Number(stars), comment: comment.trim() || undefined };
      await api.request<LineReviewStatus>(path, { method: 'POST', body });
      onDone();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.reviews.lineTitle(line)}</Subheading>
      <Segmented
        label={t.taxi.stars(Number(stars))}
        options={STARS}
        value={stars}
        onChange={setStars}
      />
      <Field label={t.reviews.comment} value={comment} onChangeText={setComment} maxLength={300} />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button title={t.reviews.send} loading={busy} onPress={() => void send()} />
    </Card>
  );
}
