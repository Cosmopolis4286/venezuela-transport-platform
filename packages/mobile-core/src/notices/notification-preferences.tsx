import type {
  NotificationCategory,
  QuietHours,
  NotificationChannelChoice,
  NotificationPreference,
  PushApp,
} from '@vtp/shared-types';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { userMessage } from '../api/errors';
import { useApi } from '../api/use-api';
import { useAuth } from '../auth/auth-context';
import { useI18n } from '../i18n/i18n-context';
import { Banner, Body, Button, Card, Subheading } from '../ui/components';
import { Text } from '../ui/text';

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
      <QuietHoursSetting />
    </Card>
  );
}

const STEP = 30;
const DEFAULT_WINDOW: QuietHours = { startMinute: 22 * 60, endMinute: 6 * 60 };

function clock(minute: number): string {
  const hh = String(Math.floor(minute / 60)).padStart(2, '0');
  const mm = String(minute % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Quiet hours (ADR-212): the window when the phone gets notices without sound. */
function QuietHoursSetting() {
  const { api } = useAuth();
  const t = useI18n().core.notices;
  const current = useApi<QuietHours | null>('/me/quiet-hours');
  const [error, setError] = useState<string | null>(null);
  const hours = current.data ?? null;
  if (current.loading && current.data === undefined) return null;

  const save = async (next: QuietHours | null) => {
    setError(null);
    try {
      await api.request('/me/quiet-hours', {
        method: next ? 'PUT' : 'DELETE',
        body: next ?? undefined,
      });
      await current.reload();
    } catch (e) {
      setError(userMessage(e));
    }
  };
  const shift = (field: keyof QuietHours, by: number) => {
    if (!hours) return;
    const day = 24 * 60;
    void save({ ...hours, [field]: (hours[field] + by + day) % day });
  };

  return (
    <View style={{ gap: 6, paddingTop: 12 }}>
      <Subheading>{t.quietTitle}</Subheading>
      <Body muted>{t.quietHint}</Body>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text>{t.quietOn}</Text>
        <Switch
          value={hours !== null}
          onValueChange={(on) => void save(on ? DEFAULT_WINDOW : null)}
          accessibilityLabel={t.quietOn}
        />
      </View>
      {hours
        ? (
            [
              ['startMinute', t.quietFrom],
              ['endMinute', t.quietTo],
            ] as const
          ).map(([field, label]) => (
            <View
              key={field}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 }}
            >
              <Text style={{ flex: 1 }}>
                {label}: {clock(hours[field])}
              </Text>
              <Button variant="secondary" title="−" onPress={() => shift(field, -STEP)} />
              <Button variant="secondary" title="+" onPress={() => shift(field, STEP)} />
            </View>
          ))
        : null}
    </View>
  );
}
