import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/errors';
import { EVIDENCE_STEPS, fitPhoto, isTransientUploadError, sendWithRetries } from './photo-fit';

describe('fitPhoto', () => {
  it('stops at the first step that fits', async () => {
    const rendered: number[] = [];
    const result = await fitPhoto(
      async (step) => {
        rendered.push(step.maxSide);
        return `file-${step.maxSide}`;
      },
      async (uri) => (uri === 'file-1600' ? 9_000_000 : 400_000),
    );
    expect(result).toEqual({ uri: 'file-1280', bytes: 400_000 });
    expect(rendered).toEqual([1600, 1280]);
  });

  it('gives up when the lightest step is still too big', async () => {
    let tries = 0;
    const result = await fitPhoto(
      async () => `f${tries++}`,
      async () => 9_000_000,
    );
    expect(result).toBeNull();
    expect(tries).toBe(EVIDENCE_STEPS.length);
  });
});

describe('sendWithRetries', () => {
  const offline = () => new ApiError(0, 'NETWORK', 'no signal');
  const noWait = async () => undefined;

  it('retries transient failures and returns the first success', async () => {
    let calls = 0;
    const retries: number[] = [];
    const value = await sendWithRetries(
      async () => {
        calls++;
        if (calls < 3) throw offline();
        return 'ok';
      },
      { wait: noWait, onRetry: (n) => retries.push(n) },
    );
    expect(value).toBe('ok');
    expect(retries).toEqual([1, 2]);
  });

  it('stops after the attempts and throws the last error', async () => {
    let calls = 0;
    await expect(
      sendWithRetries(
        async () => {
          calls++;
          throw offline();
        },
        { wait: noWait },
      ),
    ).rejects.toBeInstanceOf(ApiError);
    expect(calls).toBe(3);
  });

  it('does not repeat an answer from the server that would not change', async () => {
    let calls = 0;
    await expect(
      sendWithRetries(
        async () => {
          calls++;
          throw new ApiError(400, 'VALIDATION_FAILED', 'bad photo');
        },
        { wait: noWait },
      ),
    ).rejects.toBeInstanceOf(ApiError);
    expect(calls).toBe(1);
    expect(isTransientUploadError(new ApiError(503, 'VALIDATION_FAILED', ''))).toBe(true);
    expect(isTransientUploadError(new Error('x'))).toBe(false);
  });
});
