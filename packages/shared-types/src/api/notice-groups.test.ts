import { describe, expect, it } from 'vitest';
import { groupInboxNotices, type InboxNotice } from './notifications.js';

const at = (hoursAgo: number) =>
  new Date(Date.UTC(2026, 0, 10, 12) - hoursAgo * 3_600_000).toISOString();
const notice = (
  id: string,
  kind: InboxNotice['kind'],
  hoursAgo: number,
  read = false,
): InboxNotice => ({
  id,
  kind,
  reference: null,
  createdAt: at(hoursAgo),
  read,
  count: 1,
  ids: [id],
});

describe('groupInboxNotices', () => {
  it('folds same-kind, same-state notices close in time and keeps the newest first', () => {
    const grouped = groupInboxNotices([
      notice('a', 'taxi_requested', 0),
      notice('b', 'trip_reminder', 1),
      notice('c', 'taxi_requested', 2),
      notice('d', 'taxi_requested', 3),
    ]);
    expect(grouped.map((n) => [n.id, n.count, n.ids])).toEqual([
      ['a', 3, ['a', 'c', 'd']],
      ['b', 1, ['b']],
    ]);
  });

  it('does not mix read with unread, far apart notices or the ones that always arrive', () => {
    const grouped = groupInboxNotices([
      notice('a', 'taxi_requested', 0),
      notice('b', 'taxi_requested', 1, true),
      notice('c', 'taxi_requested', 7),
      notice('s1', 'safety_alert', 8),
      notice('s2', 'safety_alert', 8.5),
    ]);
    expect(grouped.map((n) => [n.id, n.count])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 1],
      ['s1', 1],
      ['s2', 1],
    ]);
  });
});
