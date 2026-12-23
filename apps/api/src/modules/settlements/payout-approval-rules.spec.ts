import { effectiveApprovals } from './payout-approval-rules.js';

describe('effectiveApprovals', () => {
  it('lets the only finance person approve alone', () => {
    expect(effectiveApprovals(1, 1)).toBe(1);
    expect(effectiveApprovals(3, 1)).toBe(1);
    expect(effectiveApprovals(2, 0)).toBe(1);
  });

  it('asks for the other people available, never more than configured', () => {
    expect(effectiveApprovals(1, 2)).toBe(1);
    expect(effectiveApprovals(3, 2)).toBe(1);
    expect(effectiveApprovals(3, 3)).toBe(2);
    expect(effectiveApprovals(2, 10)).toBe(2);
  });
});
