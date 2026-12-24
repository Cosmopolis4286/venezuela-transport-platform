import {
  Badge,
  Body,
  Button,
  Card,
  EmptyState,
  Heading,
  Screen,
  SkeletonList,
  Subheading,
  useApi,
  useAuth,
  useToast,
  userMessage,
} from '@vtp/mobile-core';
import { WAITLIST_MAX_ENTRIES } from '@vtp/shared-types';
import type { WaitlistEntry, WaitlistResumedEntry, WaitlistSuggestion } from '@vtp/shared-types';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';
import { daysSince } from '@/lib/waitlist-view';

/**
 * Routes the passenger waits for, the ones that already run again and other stopped routes they
 * can ask to be told about (ADR-131, ADR-241).
 */
export default function WaitlistScreen() {
  const { t } = useT();
  const { api } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const list = useApi<WaitlistEntry[]>('/me/waitlist');
  const back = useApi<WaitlistResumedEntry[]>('/me/waitlist/resumed');
  const others = useApi<WaitlistSuggestion[]>('/me/waitlist/suggestions');
  const [busy, setBusy] = useState<string | null>(null);

  const reloadAll = () => {
    list.reload();
    back.reload();
    others.reload();
  };
  const act = async (key: string, run: () => Promise<void>, done: string) => {
    setBusy(key);
    try {
      await run();
      toast.show(done, 'success');
      reloadAll();
    } catch (e) {
      toast.show(userMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };
  const leave = (routeId: string, done: string) =>
    act(
      `leave-${routeId}`,
      async () => {
        await api.request(`/me/waitlist/${routeId}`, { method: 'DELETE' });
      },
      done,
    );
  const join = (routeId: string) =>
    act(
      `join-${routeId}`,
      async () => {
        await api.request('/me/waitlist', { method: 'POST', body: { routeId } });
      },
      t.waitlist.joined,
    );

  const waiting = list.data ?? [];
  const resumed = back.data ?? [];
  const suggestions = others.data ?? [];
  const full = waiting.length >= WAITLIST_MAX_ENTRIES;
  const empty = list.data && waiting.length === 0 && resumed.length === 0;

  return (
    <Screen>
      {list.error && !list.data ? (
        <LoadError loading={list.loading} onRetry={reloadAll}>
          {list.error.userMessage}
        </LoadError>
      ) : null}
      {!list.data && list.loading ? <SkeletonList /> : null}

      {resumed.length > 0 ? (
        <>
          <Heading>{t.waitlist.backTitle}</Heading>
          {resumed.map((entry) => (
            <Card key={entry.routeId}>
              <Subheading>{entry.routeName}</Subheading>
              <Badge label={t.waitlist.backBadge} tone="success" />
              <Body muted>
                {entry.organizationName} ·{' '}
                {t.waitlist.notifiedOn(t.waitlist.ago(daysSince(entry.notifiedAt)))}
              </Body>
              <Button title={t.waitlist.findTrip} onPress={() => router.push('/')} />
              <Button
                variant="secondary"
                title={t.waitlist.remove}
                loading={busy === `leave-${entry.routeId}`}
                onPress={() => void leave(entry.routeId, t.waitlist.removed)}
              />
            </Card>
          ))}
          <Body muted>{t.waitlist.removeAuto}</Body>
        </>
      ) : null}

      {list.data && waiting.length > 0 ? (
        <>
          <Heading>{t.waitlist.waitingTitle(waiting.length)}</Heading>
          {waiting.map((entry) => (
            <Card key={entry.routeId}>
              <Subheading>{entry.routeName}</Subheading>
              <Badge label={t.waitlist.noService} tone="warning" />
              <Body muted>
                {entry.organizationName}
                {entry.notice ? ` · ${entry.notice.reason}` : ''}
              </Body>
              <Body muted>
                {t.waitlist.waitingSince(t.waitlist.since(daysSince(entry.joinedAt)))}
              </Body>
              <Button
                variant="secondary"
                title={t.waitlist.leave}
                loading={busy === `leave-${entry.routeId}`}
                onPress={() => void leave(entry.routeId, t.waitlist.left)}
              />
            </Card>
          ))}
        </>
      ) : null}
      {full ? <Body muted>{t.waitlist.full}</Body> : null}

      {empty ? (
        <EmptyState
          icon="notifications-outline"
          title={t.waitlist.empty}
          actionTitle={t.waitlist.emptyAction}
          onAction={() => router.push('/')}
        />
      ) : null}

      {suggestions.length > 0 ? (
        <>
          <Heading>{t.waitlist.othersTitle}</Heading>
          {suggestions.map((s) => (
            <Card key={s.routeId}>
              <Subheading>{s.routeName}</Subheading>
              <Body muted>
                {s.organizationName} · {s.notice.reason}
              </Body>
              <Button
                variant="secondary"
                title={t.waitlist.notifyMe}
                disabled={full}
                loading={busy === `join-${s.routeId}`}
                onPress={() => void join(s.routeId)}
              />
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
