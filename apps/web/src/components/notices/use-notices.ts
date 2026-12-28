'use client';

import type { InboxNotice, InboxResponse } from '@vtp/shared-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadNotices,
  markNoticesRead,
  type LoadNoticesOptions,
} from '@/app/(site)/notices-actions';

/**
 * The notices of the signed-in person: loaded now, again every `pollMs` while the tab is visible
 * and when it becomes visible. `read` drops the count at once and lets the server have the last
 * word on the next refresh. `now` ticks too, so «hace 3 min» keeps up without a new request.
 */
export function useNotices(options: LoadNoticesOptions, pollMs = 60_000) {
  const [inbox, setInbox] = useState<InboxResponse | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const alive = useRef(true);
  const { unread, limit } = options;

  const refresh = useCallback(() => {
    void loadNotices({ unread, limit }).then((next) => {
      if (alive.current && next) {
        setInbox(next);
        setNow(Date.now());
      }
    });
  }, [unread, limit]);

  useEffect(() => {
    alive.current = true;
    refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, pollMs);
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive.current = false;
      clearInterval(timer);
      clearInterval(clock);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh, pollMs]);

  const read = (ids?: string[]) => {
    setInbox((current) => {
      if (!current) return current;
      const touched = (n: InboxNotice) => !ids || n.ids.some((id) => ids.includes(id));
      const freed = ids
        ? current.items.filter((n) => !n.read && touched(n)).reduce((sum, n) => sum + n.count, 0)
        : current.unread;
      return {
        ...current,
        unread: Math.max(0, current.unread - freed),
        items: current.items.map((n) => (touched(n) ? { ...n, read: true } : n)),
      };
    });
    void markNoticesRead(ids).then(refresh);
  };

  return { inbox, now, refresh, read };
}
