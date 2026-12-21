import { describe, expect, it } from 'vitest';
import { guardAction } from './guard-action';

const form = new FormData();

describe('guardAction', () => {
  it('passes the result through', async () => {
    const guarded = guardAction(
      async () => ({ success: 'ok' }),
      () => 'failed',
    );
    expect(await guarded({}, form)).toEqual({ success: 'ok' });
  });

  it('turns a failed request into a message', async () => {
    const guarded = guardAction(
      async () => {
        throw new TypeError('Failed to fetch');
      },
      () => 'failed',
    );
    expect(await guarded({}, form)).toEqual({ error: 'failed' });
  });

  it('lets redirects and not-found through', async () => {
    const redirect = Object.assign(new Error('NEXT_REDIRECT'), {
      digest: 'NEXT_REDIRECT;push;/x;307',
    });
    const guarded = guardAction(
      async () => {
        throw redirect;
      },
      () => 'failed',
    );
    await expect(guarded({}, form)).rejects.toBe(redirect);
  });
});
