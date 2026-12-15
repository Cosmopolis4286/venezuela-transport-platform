import {
  Body,
  Button,
  Card,
  Screen,
  Subheading,
  useApi,
  useAuth,
  useToast,
  userMessage,
} from '@vtp/mobile-core';
import type { WaitlistEntry } from '@vtp/shared-types';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';

/** Routes the passenger waits for; each one can be left (ADR-131). */
export default function WaitlistScreen() {
  const { t } = useT();
  const { api } = useAuth();
  const toast = useToast();
  const list = useApi<WaitlistEntry[]>('/me/waitlist');
  const [leaving, setLeaving] = useState<string | null>(null);

  const leave = async (routeId: string) => {
    setLeaving(routeId);
    try {
      await api.request(`/me/waitlist/${routeId}`, { method: 'DELETE' });
      toast.show(t.waitlist.left, 'success');
      list.reload();
    } catch (e) {
      toast.show(userMessage(e), 'error');
    } finally {
      setLeaving(null);
    }
  };

  return (
    <Screen>
      {list.error && !list.data ? (
        <LoadError loading={list.loading} onRetry={list.reload}>
          {list.error.userMessage}
        </LoadError>
      ) : null}
      {!list.data && list.loading ? <ActivityIndicator /> : null}
      {list.data?.length === 0 ? <Body muted>{t.waitlist.empty}</Body> : null}
      {list.data?.map((entry) => (
        <Card key={entry.routeId}>
          <Subheading>{entry.routeName}</Subheading>
          <Body muted>
            {entry.organizationName}
            {entry.notice ? ` · ${entry.notice.reason}` : ''}
          </Body>
          <Button
            variant="secondary"
            title={t.waitlist.leave}
            loading={leaving === entry.routeId}
            onPress={() => void leave(entry.routeId)}
          />
        </Card>
      ))}
    </Screen>
  );
}
