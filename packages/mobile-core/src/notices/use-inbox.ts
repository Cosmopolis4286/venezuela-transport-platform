import type { InboxResponse, PushApp } from '@vtp/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../auth/auth-context';
import { setAppBadge } from '../push/push-registration';

const POLL_MS = 60_000;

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
      setInbox(await api.request<InboxResponse>(`/me/notices?app=${app}&limit=50`));
    } catch {
      // Without signal the list shown stays as it was.
    }
  }, [api, app]);

  useEffect(() => {
    if (!signedIn) return;
    // First load right after mounting, then every minute.
    const first = setTimeout(() => void reload(), 0);
    const timer = setInterval(() => void reload(), POLL_MS);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void reload();
    });
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      subscription.remove();
    };
  }, [signedIn, reload]);

  const unread = inbox?.unread ?? 0;
  useEffect(() => {
    if (signedIn && inbox) void setAppBadge(unread);
  }, [signedIn, inbox, unread]);

  /** Marks one notice (or all) as read: the count drops now and the server confirms after. */
  const markRead = useCallback(
    async (id?: string) => {
      setInbox((current) =>
        current
          ? {
              unread: id
                ? Math.max(
                    0,
                    current.unread - (current.items.some((n) => n.id === id && !n.read) ? 1 : 0),
                  )
                : 0,
              items: current.items.map((n) => (!id || n.id === id ? { ...n, read: true } : n)),
            }
          : current,
      );
      try {
        await api.request(id ? `/me/notices/${id}/read` : '/me/notices/read', { method: 'POST' });
      } catch {
        // The next refresh brings the server's truth.
      }
      await reload();
    },
    [api, reload],
  );

  return { inbox, unread, reload, markRead };
}
