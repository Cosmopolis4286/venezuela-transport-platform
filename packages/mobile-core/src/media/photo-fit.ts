import { ApiError } from '../api/errors';

/** The API takes photos up to this size (5 MB). */
export const EVIDENCE_MAX_BYTES = 5 * 1024 * 1024;

/**
 * From the best quality to the lightest: each step limits the long side in pixels and sets the
 * JPEG quality. A phone photo of 12 MP and 4 MB lands near 300 KB at the first one, which a weak
 * mobile connection can send.
 */
export const EVIDENCE_STEPS = [
  { maxSide: 1600, quality: 0.7 },
  { maxSide: 1280, quality: 0.55 },
  { maxSide: 960, quality: 0.45 },
] as const;

export interface FittedPhoto {
  uri: string;
  bytes: number;
}

/**
 * Tries each step until the result fits `limit`; null when even the lightest does not. `render`
 * and `measure` are injected so the choice is testable without a phone.
 */
export async function fitPhoto(
  render: (step: (typeof EVIDENCE_STEPS)[number]) => Promise<string>,
  measure: (uri: string) => Promise<number>,
  limit = EVIDENCE_MAX_BYTES,
): Promise<FittedPhoto | null> {
  for (const step of EVIDENCE_STEPS) {
    const uri = await render(step);
    const bytes = await measure(uri);
    if (bytes <= limit) return { uri, bytes };
  }
  return null;
}

/** An error worth sending again: the request never arrived, or a proxy or server was busy. */
export function isTransientUploadError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'NETWORK' ||
      error.status === 502 ||
      error.status === 503 ||
      error.status === 504)
  );
}

/**
 * Runs `send`, repeating after a short wait while the failure is transient (weak signal). Any
 * answer that is not transient stops it. Makes `attempts` tries at most.
 */
export async function sendWithRetries<T>(
  send: () => Promise<T>,
  options: {
    attempts?: number;
    delayMs?: number;
    wait?: (ms: number) => Promise<void>;
    onRetry?: (attempt: number) => void;
  } = {},
): Promise<T> {
  const {
    attempts = 3,
    delayMs = 2_000,
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    onRetry,
  } = options;
  for (let attempt = 1; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (attempt >= attempts || !isTransientUploadError(error)) throw error;
      onRetry?.(attempt);
      await wait(delayMs * attempt);
    }
  }
}
