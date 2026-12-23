'use client';

import { NOTICE_TITLES, type InboxNotice, type InboxResponse } from '@vtp/shared-types';
import { Bell, BellOff, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadNotices, markNoticesRead } from '@/app/(site)/notices-actions';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { lastSeenText } from '@/lib/devices';
import { cn } from '@/lib/utils';

const POLL_MS = 60_000;

/** Where a notice leads in the web panels; null when it has no page there (the app has it). */
function noticeHref(notice: InboxNotice): string | null {
  const ref = notice.reference;
  if (!ref) return null;
  switch (ref.key) {
    case 'bookingId':
      return `/portal/bookings/${ref.id}`;
    case 'tripId':
      return `/portal/driving/${ref.id}`;
    case 'organizationId':
      return `/portal/organizations/${ref.id}`;
    case 'invitationId':
      return '/portal';
    default:
      return null;
  }
}

/**
 * The bell in the top bar: unread count, the latest notices (each opens what it is about) and
 * "mark all as read". It refreshes itself every minute while the tab is visible, and when opened.
 */
export function NoticeBell() {
  const [inbox, setInbox] = useState<InboxResponse | null>(null);
  const [open, setOpen] = useState(false);
  const alive = useRef(true);

  const refresh = useCallback(() => {
    void loadNotices().then((next) => {
      if (alive.current && next) setInbox(next);
    });
  }, []);

  useEffect(() => {
    alive.current = true;
    refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const unread = inbox?.unread ?? 0;
  const read = (ids?: string[]) => {
    // Optimistic: the count drops now, and the server has the last word on the next refresh.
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
    void markNoticesRead(ids).then(refresh);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) refresh();
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread > 0 ? `Avisos: ${unread} sin leer` : 'Avisos'}
          className="relative rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none"
        >
          <Bell className="h-5 w-5" aria-hidden />
          {unread > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-none font-bold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] max-w-[calc(100vw-1.5rem)] p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <p className="text-sm font-semibold">Avisos</p>
          {unread > 0 ? (
            <button
              type="button"
              onClick={() => read()}
              className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden />
              Marcar todo como leído
            </button>
          ) : null}
        </div>
        {inbox === null || inbox.items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
            <BellOff className="h-6 w-6" aria-hidden />
            {inbox === null ? 'Cargando…' : 'No tienes avisos todavía.'}
          </div>
        ) : (
          <ul className="max-h-96 overflow-y-auto">
            {inbox.items.map((notice) => {
              const href = noticeHref(notice);
              const body = (
                <>
                  <span
                    aria-hidden
                    className={cn(
                      'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                      notice.read ? 'bg-transparent' : 'bg-primary',
                    )}
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className={cn('text-sm', notice.read ? 'font-normal' : 'font-semibold')}>
                      {NOTICE_TITLES[notice.kind]}
                      {notice.count > 1 ? (
                        <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          ×{notice.count}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {lastSeenText(notice.createdAt)}
                    </span>
                  </span>
                </>
              );
              const row = 'flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-muted';
              return (
                <li key={notice.id} className="border-b last:border-0">
                  {href ? (
                    <Link
                      href={href}
                      className={row}
                      onClick={() => {
                        if (!notice.read) read(notice.ids);
                        setOpen(false);
                      }}
                    >
                      {body}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className={row}
                      onClick={() => !notice.read && read(notice.ids)}
                    >
                      {body}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
