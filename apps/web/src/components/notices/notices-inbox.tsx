'use client';

import { BellOff, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { NoticeGroups } from './notice-groups';
import { useNotices } from './use-notices';

const PAGE = 30;
const MAX = 100;

/**
 * «Todos mis avisos»: the same notices as the bell, with a filter (all / unread), «ver más» and
 * «marcar todo como leído». It refreshes itself every 30 seconds while the tab is visible.
 */
export function NoticesInbox() {
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const { inbox, now, read } = useNotices({ unread: onlyUnread, limit }, 30_000);
  const tab = (active: boolean) =>
    cn(
      'rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
      active
        ? 'bg-primary text-primary-foreground'
        : 'bg-muted text-muted-foreground hover:bg-muted/70',
    );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2" role="group" aria-label="Filtro de avisos">
          <button
            type="button"
            aria-pressed={!onlyUnread}
            className={tab(!onlyUnread)}
            onClick={() => {
              setOnlyUnread(false);
              setLimit(PAGE);
            }}
          >
            Todos
          </button>
          <button
            type="button"
            aria-pressed={onlyUnread}
            className={tab(onlyUnread)}
            onClick={() => {
              setOnlyUnread(true);
              setLimit(PAGE);
            }}
          >
            Sin leer{inbox && inbox.unread > 0 ? ` (${inbox.unread})` : ''}
          </button>
        </div>
        {inbox && inbox.unread > 0 ? (
          <Button type="button" variant="outline" size="sm" onClick={() => read()}>
            <CheckCheck className="h-4 w-4" aria-hidden />
            Marcar todo como leído
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden p-0">
        {inbox === null ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">Cargando…</p>
        ) : inbox.items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
            <BellOff className="h-6 w-6" aria-hidden />
            {onlyUnread ? 'No tienes avisos sin leer.' : 'No tienes avisos todavía.'}
          </div>
        ) : (
          <NoticeGroups items={inbox.items} now={now} onRead={read} />
        )}
      </Card>
      {inbox?.hasMore && limit < MAX ? (
        <div className="text-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => setLimit((n) => Math.min(MAX, n + PAGE))}
          >
            Ver más avisos
          </Button>
        </div>
      ) : null}
      {inbox?.hasMore && limit >= MAX ? (
        <p className="text-center text-xs text-muted-foreground">
          Se muestran los últimos {MAX} avisos.
        </p>
      ) : null}
    </div>
  );
}
