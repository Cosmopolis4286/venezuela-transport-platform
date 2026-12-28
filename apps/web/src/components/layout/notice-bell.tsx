'use client';

import { BellOff, Bell, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { NoticeGroups } from '@/components/notices/notice-groups';
import { useNotices } from '@/components/notices/use-notices';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/**
 * The bell in the top bar: unread count, the latest notices (each opens what it is about, with
 * its own actions) and «Marcar todo como leído». It refreshes itself every 30 seconds while the
 * tab is visible, when the tab comes back and when opened. «Ver todos» opens the full list.
 */
export function NoticeBell() {
  const [open, setOpen] = useState(false);
  const { inbox, now, refresh, read } = useNotices({}, 30_000);
  const admin = usePathname().startsWith('/admin');
  const unread = inbox?.unread ?? 0;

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
      <PopoverContent align="end" className="w-[24rem] max-w-[calc(100vw-1.5rem)] p-0">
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
          <div className="max-h-96 overflow-y-auto">
            <NoticeGroups
              items={inbox.items}
              now={now}
              onRead={read}
              onOpen={() => setOpen(false)}
            />
          </div>
        )}
        <div className="border-t px-4 py-2 text-center">
          <Link
            href={admin ? '/admin/notices' : '/portal/notices'}
            onClick={() => setOpen(false)}
            className="text-xs font-medium text-primary hover:underline"
          >
            Ver todos mis avisos
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
