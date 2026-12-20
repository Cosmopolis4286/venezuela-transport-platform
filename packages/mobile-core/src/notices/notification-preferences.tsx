import type {
  NotificationCategory,
  NotificationChannelChoice,
  NotificationPreference,
  PushApp,
} from '@vtp/shared-types';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { userMessage } from '../api/errors';
import { useApi } from '../api/use-api';
import { useAuth } from '../auth/auth-context';
import { useI18n } from '../i18n/i18n-context';
import { Banner, Body, Card, Subheading } from '../ui/components';

/**
 * "Avisos" (ADR-158): turns whole groups of notices on or off, by channel. Safety notices and
 * those about the account's status are not listed: they always arrive.
 */
export function NotificationPreferences({ app }: { app: PushApp }) {
  const { api } = useAuth();
  const t = useI18n().core.notices;
  const prefs = useApi<NotificationPreference[]>(`/me/notification-preferences?app=${app}`);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const reload = prefs.reload;

  if (!prefs.data?.length) return null;

  const valueOf = (item: NotificationPreference, channel: NotificationChannelChoice) =>
    saved[`${item.category}:${channel}`] ?? item[channel];

  const change = async (
    category: NotificationCategory,
    channel: NotificationChannelChoice,
    enabled: boolean,
  ) => {
    setError(null);
    setSaved((current) => ({ ...current, [`${category}:${channel}`]: enabled }));
    try {
      await api.request('/me/notification-preferences', {
        method: 'PUT',
        body: { category, channel, enabled },
      });
      await reload();
    } catch (e) {
      setSaved((current) => ({ ...current, [`${category}:${channel}`]: !enabled }));
      setError(userMessage(e));
    }
  };

  return (
    <Card>
      <Subheading>{t.title}</Subheading>
      <Body muted>{t.hint}</Body>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {prefs.data.map((item) => (
        <View key={item.category} style={{ gap: 4, paddingVertical: 4 }}>
          <Text style={{ fontWeight: '600' }}>{t.groups[item.category]}</Text>
          {(['push', 'email'] as const).map((channel) => (
            <View
              key={channel}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text>{t[channel]}</Text>
              <Switch
                value={valueOf(item, channel)}
                onValueChange={(enabled) => void change(item.category, channel, enabled)}
                accessibilityLabel={`${t.groups[item.category]}: ${t[channel]}`}
              />
            </View>
          ))}
        </View>
      ))}
    </Card>
  );
}
