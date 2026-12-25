import { describe, expect, it } from 'vitest';
import { LAUNCH_TEXTS, summarize } from './launch-checks';

describe('launch checks', () => {
  it('has Spanish text for every check the API reports', () => {
    const ids = [
      'mail',
      'push',
      'alert-email',
      'support-whatsapp',
      'public-web-url',
      'payment-provider',
      'payout-provider',
      'rate-limit-store',
      'zone-active',
      'zone-center',
      'stops',
      'fares',
      'official-fares',
      'lines',
      'drivers',
      'rcv',
      'payment-accounts',
      'fiscal',
      'bcv-rate',
      'independent-commission',
    ];
    for (const id of ids) expect(LAUNCH_TEXTS[id]?.title, id).toBeTruthy();
  });

  it('counts ready, warning and blocking checks', () => {
    const check = (status: 'ok' | 'warn' | 'fail') => ({
      id: 'x',
      group: 'server' as const,
      status,
      count: null,
    });
    expect(summarize([check('ok'), check('ok'), check('warn'), check('fail')])).toEqual({
      total: 4,
      ok: 2,
      warn: 1,
      fail: 1,
    });
  });
});
