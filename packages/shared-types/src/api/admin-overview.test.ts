import { describe, expect, it } from 'vitest';
import { adminQueueIsLate, type AdminQueue } from './admin-overview.js';

const NOW = Date.parse('2026-12-25T12:00:00Z');
const waiting = (key: AdminQueue['key'], hours: number, count = 1): AdminQueue => ({
  key,
  count,
  oldestAt: new Date(NOW - hours * 3_600_000).toISOString(),
});

describe('adminQueueIsLate', () => {
  it('is never late when the queue is empty', () => {
    expect(adminQueueIsLate({ key: 'support', count: 0, oldestAt: null }, NOW)).toBe(false);
  });
  it('is late once the oldest item passes the limit of its queue', () => {
    expect(adminQueueIsLate(waiting('support', 23), NOW)).toBe(false);
    expect(adminQueueIsLate(waiting('support', 25), NOW)).toBe(true);
    expect(adminQueueIsLate(waiting('refunds', 25), NOW)).toBe(false);
    expect(adminQueueIsLate(waiting('refunds', 49), NOW)).toBe(true);
  });
  it('is late at once for an emergency', () => {
    expect(adminQueueIsLate(waiting('safety', 0.01), NOW)).toBe(true);
  });
});
