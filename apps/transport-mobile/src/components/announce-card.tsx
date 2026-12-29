import {
  Banner,
  Body,
  Button,
  Card,
  Heading,
  Segmented,
  useApi,
  useAuth,
  userMessage,
} from '@vtp/mobile-core';
import {
  ANNOUNCEMENT_MAX_ACTIVE,
  networkClock,
  type AnnounceOption,
  type DriverAnnouncements,
} from '@vtp/shared-types';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';
import { feedback } from '@/lib/feedback';

const WAIT_MINUTES = ['30', '60', '120', '180'] as const;

const optionKey = (o: AnnounceOption) => `${o.from.id}:${o.to.id}:${o.mode}`;
const optionName = (
  o: Pick<AnnounceOption, 'from' | 'to' | 'mode'>,
  modes: Record<string, string>,
) => `${o.from.name} → ${o.to.name} (${modes[o.mode] ?? o.mode})`;

/**
 * "Hoy voy a Tucupita" (ADR-323): the driver says which stretch they will ride and when. The
 * passengers asking for it see the time and those already waiting are told. It promises nothing.
 */
export function AnnounceCard() {
  const { api } = useAuth();
  const { t } = useT();
  const waits = WAIT_MINUTES.map((value) => ({
    value,
    label:
      value === '60'
        ? t.announce.hour
        : Number(value) >= 120
          ? t.announce.hours(Number(value) / 60)
          : t.announce.minutes(Number(value)),
  }));
  const view = useApi<DriverAnnouncements>('/me/taxi/announcements');
  const [choice, setChoice] = useState<string | null>(null);
  const [wait, setWait] = useState<string>('60');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const data = view.data;
  if (!data || (!data.options.length && !data.announcements.length)) return null;
  const chosen = data.options.find((o) => optionKey(o) === choice) ?? null;

  const act = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ tone: 'success', text: success });
      feedback('success');
      setChoice(null);
    } catch (e) {
      setMessage({ tone: 'error', text: userMessage(e) });
      feedback('error');
    } finally {
      setBusy(false);
      await view.reload();
    }
  };

  return (
    <>
      <Heading>{t.announce.title}</Heading>
      <Card>
        <Body muted>{t.announce.body}</Body>
        {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
        {data.announcements.map((a) => (
          <Card key={a.id}>
            <Body>{optionName(a, t.announce.mode)}</Body>
            <Body muted>{t.announce.leavesAt(networkClock(a.departsAt))}</Body>
            <Button
              title={t.announce.remove}
              variant="secondary"
              disabled={busy}
              onPress={() =>
                void act(
                  () => api.request(`/me/taxi/announcements/${a.id}/cancel`, { method: 'POST' }),
                  t.announce.removed,
                )
              }
            />
          </Card>
        ))}
        {data.announcements.length >= ANNOUNCEMENT_MAX_ACTIVE ? (
          <Body muted>{t.announce.full(ANNOUNCEMENT_MAX_ACTIVE)}</Body>
        ) : (
          <>
            <Body>{t.announce.where}</Body>
            {data.options.map((o) => (
              <Button
                key={optionKey(o)}
                title={optionName(o, t.announce.mode)}
                variant={optionKey(o) === choice ? 'primary' : 'secondary'}
                onPress={() => setChoice(optionKey(o))}
              />
            ))}
            {chosen ? (
              <>
                <Segmented
                  label={t.announce.leavesIn}
                  options={waits}
                  value={wait}
                  onChange={setWait}
                />
                <Button
                  title={t.announce.announce}
                  loading={busy}
                  onPress={() =>
                    void act(
                      () =>
                        api.request('/me/taxi/announcements', {
                          method: 'POST',
                          body: {
                            fromStopId: chosen.from.id,
                            toStopId: chosen.to.id,
                            mode: chosen.mode,
                            departsAt: new Date(Date.now() + Number(wait) * 60_000).toISOString(),
                          },
                        }),
                      t.announce.done,
                    )
                  }
                />
              </>
            ) : null}
          </>
        )}
      </Card>
    </>
  );
}
