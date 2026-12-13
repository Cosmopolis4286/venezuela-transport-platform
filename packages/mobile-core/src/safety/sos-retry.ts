import { ApiError } from '../api/errors';

export interface SosRetryOptions {
  /** Pause between attempts. */
  intervalMs?: number;
  /** After this long without signal the attempts stop. */
  giveUpAfterMs?: number;
  /** The first attempt did not reach the server: tell the person what to do meanwhile. */
  onWaiting?: () => void;
  /** Injectable for tests. */
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

export interface SosRetry {
  /** Resolves true once the alert reached VTP, false if it was cancelled or the time ran out. */
  done: Promise<boolean>;
  cancel: () => void;
}

/**
 * Sends the emergency alert (ADR-043) and, when there is no signal, keeps trying every few
 * seconds for a while (ADR-095). The phone call to 911 is made first and does not depend on this.
 * Only "never reached the server" failures are retried; any answer from the API, an error
 * included, stops it and is thrown, because repeating it would not help.
 */
export function sendSosWithRetry(
  send: () => Promise<unknown>,
  options: SosRetryOptions = {},
): SosRetry {
  const {
    intervalMs = 15_000,
    giveUpAfterMs = 20 * 60_000,
    onWaiting,
    now = Date.now,
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = options;
  let cancelled = false;
  const started = now();
  const done = (async () => {
    let waiting = false;
    while (!cancelled) {
      try {
        await send();
        return true;
      } catch (error) {
        const offline = error instanceof ApiError && error.code === 'NETWORK';
        if (!offline) throw error;
        if (!waiting) {
          waiting = true;
          onWaiting?.();
        }
        if (now() - started >= giveUpAfterMs) return false;
        await wait(intervalMs);
      }
    }
    return false;
  })();
  return {
    done,
    cancel: () => {
      cancelled = true;
    },
  };
}
