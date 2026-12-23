import { fingerprint } from './reconciliation.service.js';

describe('fingerprint', () => {
  const a = { check: 'approval_stuck' as const, count: 2, examples: ['x', 'y'] };
  const b = { check: 'payment_without_earning' as const, count: 1, examples: ['z'] };

  it('does not depend on the order of the findings or of their examples', () => {
    expect(fingerprint([a, b])).toBe(fingerprint([b, { ...a, examples: ['y', 'x'] }]));
  });

  it('changes when something new differs', () => {
    expect(fingerprint([a])).not.toBe(fingerprint([a, b]));
    expect(fingerprint([a])).not.toBe(fingerprint([{ ...a, count: 3 }]));
  });
});
