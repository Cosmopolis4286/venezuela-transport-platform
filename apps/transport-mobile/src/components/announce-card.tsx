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
import { feedback } from '@/lib/feedback';

const MODE_NAME = { taxi: 'taxi', motorcycle: 'moto' } as const;
const WAITS = [
  { value: '30', label: '30 min' },
  { value: '60', label: '1 h' },
  { value: '120', label: '2 h' },
  { value: '180', label: '3 h' },
] as const;

const optionKey = (o: AnnounceOption) => `${o.from.id}:${o.to.id}:${o.mode}`;
const optionName = (o: Pick<AnnounceOption, 'from' | 'to' | 'mode'>) =>
  `${o.from.name} → ${o.to.name} (${MODE_NAME[o.mode as keyof typeof MODE_NAME] ?? o.mode})`;

/**
 * "Hoy voy a Tucupita" (ADR-323): the driver says which stretch they will ride and when. The
 * passengers asking for it see the time and those already waiting are told. It promises nothing.
 */
export function AnnounceCard() {
  const { api } = useAuth();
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
      <Heading>Hoy voy a…</Heading>
      <Card>
        <Body muted>
          Avisa a qué tramo vas y a qué hora sales: los pasajeros que piden ese tramo lo ven, y los
          que ya esperan reciben un aviso. No te obliga a nada.
        </Body>
        {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
        {data.announcements.map((a) => (
          <Card key={a.id}>
            <Body>{optionName(a)}</Body>
            <Body muted>Sales a las {networkClock(a.departsAt)}</Body>
            <Button
              title="Quitar anuncio"
              variant="secondary"
              disabled={busy}
              onPress={() =>
                void act(
                  () => api.request(`/me/taxi/announcements/${a.id}/cancel`, { method: 'POST' }),
                  'Quitaste el anuncio.',
                )
              }
            />
          </Card>
        ))}
        {data.announcements.length >= ANNOUNCEMENT_MAX_ACTIVE ? (
          <Body muted>
            Tienes {ANNOUNCEMENT_MAX_ACTIVE} anuncios: quita uno para anunciar otro.
          </Body>
        ) : (
          <>
            <Body>¿A dónde vas?</Body>
            {data.options.map((o) => (
              <Button
                key={optionKey(o)}
                title={optionName(o)}
                variant={optionKey(o) === choice ? 'primary' : 'secondary'}
                onPress={() => setChoice(optionKey(o))}
              />
            ))}
            {chosen ? (
              <>
                <Segmented label="Sales en" options={WAITS} value={wait} onChange={setWait} />
                <Button
                  title="Anunciar"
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
                      'Listo: los pasajeros de ese tramo lo verán.',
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
