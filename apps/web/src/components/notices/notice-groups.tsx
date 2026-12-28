'use client';

import type { InboxNotice } from '@vtp/shared-types';
import { noticeDayLabel } from '@/lib/notice-style';
import { NoticeItem } from './notice-item';

/** The notices under «Hoy», «Ayer» and «Antes» (newest first, as the API gives them). */
export function NoticeGroups({
  items,
  now,
  onRead,
  onOpen,
}: {
  items: InboxNotice[];
  now: number;
  onRead: (ids: string[]) => void;
  onOpen?: () => void;
}) {
  const groups: { label: string; items: InboxNotice[] }[] = [];
  for (const item of items) {
    const label = noticeDayLabel(item.createdAt, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return (
    <div>
      {groups.map((group) => (
        <section key={group.label} aria-label={group.label}>
          <h3 className="bg-muted/50 px-4 py-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            {group.label}
          </h3>
          <ul>
            {group.items.map((notice) => (
              <li key={notice.id} className="border-b last:border-0">
                <NoticeItem notice={notice} now={now} onRead={onRead} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
