import {
  Banner,
  Body,
  Button,
  Card,
  Field,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import {
  PROBLEM_KINDS,
  PROBLEM_TEXT_MAX,
  PROBLEM_WINDOW_DAYS,
  type Booking,
  type MyProblemReport,
  type ProblemKind,
} from '@vtp/shared-types';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';

/**
 * "Reportar un problema" (ADR-059) on a paid booking once the trip has departed: what went wrong
 * (overcharged, route not completed…), and later the line's answer.
 */
export function ProblemReport({ booking }: { booking: Booking }) {
  const { api } = useAuth();
  const { t, locale } = useT();
  const report = useApi<MyProblemReport | null>(`/me/bookings/${booking.id}/problem-report`);
  const [kind, setKind] = useState<ProblemKind>('overcharged');
  const [comment, setComment] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  // Only once the trip left (the API checks it too) and while the booking is paid.
  const tripEvents = booking.trip as Booking['trip'] & {
    departedAt?: string | null;
    destinationArrivedAt?: string | null;
  };
  const reportStartsAt = tripEvents.departedAt
    ? Math.min(Date.parse(booking.trip.departsAt), Date.parse(tripEvents.departedAt))
    : Date.parse(booking.trip.departsAt);
  const reportEndsAt = tripEvents.destinationArrivedAt
    ? Date.parse(tripEvents.destinationArrivedAt)
    : Date.parse(booking.trip.arrivesAt);
  const started = reportStartsAt <= now;
  const reportingDeadline = reportEndsAt + PROBLEM_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  if (booking.status !== 'confirmed' || booking.trip.cancellation || !started) return null;
  if (report.data === undefined) return null;
  // Keep an existing report visible forever, but don't offer a form the API will reject.
  if (!report.data && now > reportingDeadline) return null;

  const sendReply = async () => {
    setBusy(true);
    setError(null);
    try {
      report.mutate(
        await api.request<MyProblemReport>(`/me/bookings/${booking.id}/problem-report/messages`, {
          body: { body: reply.trim() },
        }),
      );
      setReply('');
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (report.data) {
    return (
      <Card>
        <Subheading>{t.booking.problemTitle}</Subheading>
        <Banner tone={report.data.status === 'resolved' ? 'success' : 'info'}>
          {report.data.status === 'resolved' && report.data.resolution
            ? t.booking.problemAnswered(report.data.resolution)
            : t.booking.problemOpen(t.booking.problemKinds[report.data.kind] ?? report.data.kind)}
        </Banner>
        {report.data.history?.length ? (
          <Body>
            {report.data.history
              .map((entry) => {
                const label =
                  entry.action === 'created'
                    ? t.booking.problemEventCreated
                    : entry.action === 'reopened'
                      ? t.booking.problemEventReopened
                      : t.booking.problemEventResolved;
                const date = new Intl.DateTimeFormat(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(Date.parse(entry.occurredAt));
                return `${label} · ${date}${entry.details ? `\n${entry.details}` : ''}`;
              })
              .join('\n\n')}
          </Body>
        ) : null}
        {report.data.messages.map((message, index) => (
          <Body key={`${message.createdAt}-${index}`}>
            {message.fromCompany
              ? t.booking.problemLineSaid(message.body)
              : t.booking.problemYouSaid(message.body)}
          </Body>
        ))}
        {report.data.canFollowUp ? (
          <>
            <Field
              label={t.booking.problemReplyLabel}
              value={reply}
              onChangeText={setReply}
              multiline
              maxLength={PROBLEM_TEXT_MAX}
            />
            {error ? <Banner tone="error">{error}</Banner> : null}
            <Button
              title={t.booking.problemReplySend}
              loading={busy}
              disabled={reply.trim().length < 3}
              onPress={() => void sendReply()}
            />
          </>
        ) : null}
      </Card>
    );
  }

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      report.mutate(
        await api.request<MyProblemReport>(`/me/bookings/${booking.id}/problem-report`, {
          body: { kind, ...(comment.trim() ? { comment: comment.trim() } : {}) },
        }),
      );
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.booking.problemTitle}</Subheading>
      <Body muted>{t.booking.problemIntro}</Body>
      <Segmented
        label={t.booking.problemTitle}
        options={PROBLEM_KINDS.map((value) => ({ value, label: t.booking.problemKinds[value]! }))}
        value={kind}
        onChange={setKind}
      />
      <Field
        label={kind === 'other' ? t.booking.problemCommentOther : t.booking.problemComment}
        value={comment}
        onChangeText={setComment}
        multiline
        maxLength={PROBLEM_TEXT_MAX}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={t.booking.problemSend}
        loading={busy}
        disabled={kind === 'other' && !comment.trim()}
        onPress={() => void send()}
      />
    </Card>
  );
}
