import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { sendSosWithRetry } from './sos-retry';

const offline = () => ApiError.network(new Error('offline'));

describe('sendSosWithRetry', () => {
  it('sends at once when there is signal', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const onWaiting = vi.fn();
    expect(await sendSosWithRetry(send, { onWaiting }).done).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(onWaiting).not.toHaveBeenCalled();
  });

  it('warns once and retries until the signal comes back', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(offline())
      .mockRejectedValueOnce(offline())
      .mockResolvedValue(undefined);
    const onWaiting = vi.fn();
    const result = await sendSosWithRetry(send, { onWaiting, wait: async () => {} }).done;
    expect(result).toBe(true);
    expect(send).toHaveBeenCalledTimes(3);
    expect(onWaiting).toHaveBeenCalledTimes(1);
  });

  it('stops on an answer from the API', async () => {
    const send = vi.fn().mockRejectedValue(new ApiError(409, 'CONFLICT', 'ride finished'));
    await expect(sendSosWithRetry(send, { wait: async () => {} }).done).rejects.toMatchObject({
      status: 409,
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('gives up after the time limit and can be cancelled', async () => {
    let clock = 0;
    const send = vi.fn().mockRejectedValue(offline());
    const gaveUp = await sendSosWithRetry(send, {
      giveUpAfterMs: 60_000,
      intervalMs: 20_000,
      now: () => clock,
      wait: async (ms) => {
        clock += ms;
      },
    }).done;
    expect(gaveUp).toBe(false);
    expect(send).toHaveBeenCalledTimes(4);

    const job = sendSosWithRetry(send, { wait: async () => {} });
    job.cancel();
    expect(await job.done).toBe(false);
  });
});
