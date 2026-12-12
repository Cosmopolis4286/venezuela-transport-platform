import type { PushApp, TelegramLink, TelegramStatus } from '@vtp/shared-types';
import { useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { userMessage } from '../api/errors';
import { useApi } from '../api/use-api';
import { useAuth } from '../auth/auth-context';
import { useI18n } from '../i18n/i18n-context';
import { Banner, Body, Button, Card, Subheading } from '../ui/components';

/**
 * "Connect Telegram" (ADR-084): opens the bot with a one-time link that connects the chat to this
 * account, so notices (and the bot's menu) also arrive on Telegram. Hidden until the server has
 * the bot turned on, so it changes without a new app build.
 */
export function TelegramConnect({ app }: { app: PushApp }) {
  const { api } = useAuth();
  const t = useI18n().core.telegram;
  const status = useApi<TelegramStatus>(`/me/telegram?app=${app}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reload = status.reload;

  // Coming back from Telegram: look again, the chat may be connected now.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void reload();
    });
    return () => subscription.remove();
  }, [reload]);

  if (!status.data?.enabled) return null;

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const link = await api.request<TelegramLink>('/me/telegram/link', {
        method: 'POST',
        body: { app },
      });
      await Linking.openURL(link.url);
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request(`/me/telegram?app=${app}`, { method: 'DELETE' });
      await reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.title}</Subheading>
      <Body muted>{status.data.linked ? t.connected(status.data.username) : t.hint}</Body>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {status.data.linked ? (
        <Button
          variant="secondary"
          title={t.disconnect}
          onPress={() => void disconnect()}
          loading={busy}
        />
      ) : (
        <Button title={t.connect} onPress={() => void connect()} loading={busy} />
      )}
    </Card>
  );
}
