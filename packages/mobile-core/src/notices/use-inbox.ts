import type { InboxNotice, InboxResponse, PushApp } from '@vtp/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../auth/auth-context';
import { setAppBadge } from '../push/push-registration';
import { onPushArrived } from '../push/push-signal';

const POLL_MS = 60_000;

/**
 * Every screen that calls `useInbox` (the bell in the bottom bar, the notice center) keeps its own
 * copy. When one marks notices as read the others reload now, so the bell does not keep the old
 * count until the next minute.
 */
const changeListeners = new Set<() => void>();

/**
 * The person's notices for this app (the in-app inbox, like the web bell): refreshed every minute
 * and when the app comes back to the front, with the unread count also on the app's icon.
 */
export function useInbox(app: PushApp) {
  const { api, state } = useAuth();
  const signedIn = state.status === 'signedIn';
  const [loaded, setInbox] = useState<InboxResponse | null>(null);
  // Signed out, nothing of the last person is shown.
  const inbox = signedIn ? loaded : null;

  const reload = useCallback(async () => {
    try {
      setInbox(await api.request<InboxResponse>(`/me/notices?app=${app}&limit=50&group=1`));
    } catch {
      // Without signal the list shown stays as it was.
    }
  }, [api, app]);

  useEffect(() => {
    if (!signedIn) return;
    // First load right after mounting, then every minute.
    const first = setTimeout(() => void reload(), 0);
    // Only with the app in front: in the background nothing is downloaded (data and battery).
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void reload();
    }, POLL_MS);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void reload();
    });
    // A notice that just arrived is on the server already: the bell updates without waiting.
    const stopPush = onPushArrived(() => void reload());
    const onChange = () => void reload();
    changeListeners.add(onChange);
    return () => {
      changeListeners.delete(onChange);
      clearTimeout(first);
      clearInterval(timer);
      subscription.remove();
      stopPush();
    };
  }, [signedIn, reload]);

  const unread = inbox?.unread ?? 0;
  useEffect(() => {
    if (signedIn && inbox) void setAppBadge(unread);
  }, [signedIn, inbox, unread]);

  /** Marks these notices (a folded entry has several) or all as read: the count drops now. */
  const markRead = useCallback(
    async (ids?: string[]) => {
      setInbox((current) => {
        if (!current) return current;
        const touched = (n: InboxNotice) => !ids || n.ids.some((id) => ids.includes(id));
        const freed = ids
          ? current.items.filter((n) => !n.read && touched(n)).reduce((sum, n) => sum + n.count, 0)
          : current.unread;
        return {
          unread: Math.max(0, current.unread - freed),
          items: current.items.map((n) => (touched(n) ? { ...n, read: true } : n)),
        };
      });
      try {
        await api.request('/me/notices/read', { method: 'POST', body: ids ? { ids } : {} });
      } catch {
        // The next refresh brings the server's truth.
      }
      await reload();
      for (const listener of [...changeListeners]) listener();
    },
    [api, reload],
  );

  return { inbox, unread, reload, markRead };
}
