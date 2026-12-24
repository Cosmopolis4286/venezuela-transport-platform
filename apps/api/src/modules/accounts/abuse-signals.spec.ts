import { describe, expect, it } from 'vitest';
import { abuseSignals, type AbuseCount } from './abuse-signals.js';

const row = (patch: Partial<AbuseCount>): AbuseCount => ({
  userId: 'u1',
  name: null,
  guest: false,
  blocked: false,
  kind: 'hold_churn',
  count: 6,
  lastAt: new Date('2026-06-01T10:00:00Z'),
  ...patch,
});

describe('abuseSignals', () => {
  it('keeps accounts at or past each threshold only', () => {
    const signals = abuseSignals([
      row({ userId: 'a', count: 5 }),
      row({ userId: 'b', count: 6 }),
      row({ userId: 'c', kind: 'cash_no_show', count: 1 }),
      row({ userId: 'd', kind: 'cash_no_show', count: 2 }),
      row({ userId: 'e', kind: 'rejected_payments', count: 3 }),
    ]);
    expect(signals.map((s) => s.userId).sort()).toEqual(['b', 'd', 'e']);
  });

  it('holds guests to a lower limit, since they are free to make', () => {
    expect(abuseSignals([row({ guest: true, count: 4 })])).toHaveLength(1);
    expect(abuseSignals([row({ guest: false, count: 4 })])).toHaveLength(0);
  });

  it('lists the most recent first', () => {
    const out = abuseSignals([
      row({ userId: 'old', lastAt: new Date('2026-05-01T00:00:00Z') }),
      row({ userId: 'new', lastAt: new Date('2026-06-01T00:00:00Z') }),
    ]);
    expect(out.map((s) => s.userId)).toEqual(['new', 'old']);
  });
});
