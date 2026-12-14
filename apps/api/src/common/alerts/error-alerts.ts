import type { Request } from 'express';

/** Something that hears about unexpected errors (an e-mail to the operator, a log, a test). */
export type ErrorSink = (error: unknown, request: Request & { id?: string | number }) => void;

let sink: ErrorSink | undefined;

/** Registered once at startup by `ErrorAlertsService`; the exception filter has no DI. */
export function setErrorSink(next: ErrorSink | undefined): void {
  sink = next;
}

/** Called by the exception filter for every unexpected (500) error. Never throws. */
export function reportUnexpectedError(
  error: unknown,
  request: Request & { id?: string | number },
): void {
  try {
    sink?.(error, request);
  } catch {
    // An alert must never break the response.
  }
}

/**
 * Called when a periodic job fails (BCV rate, weekly payouts…): it reaches the same sink as a
 * 500, with the job's name where the route would be. Never throws.
 */
export function reportJobFailure(job: string, error: unknown): void {
  reportUnexpectedError(error, { method: 'JOB', path: job } as Request & { id?: string | number });
}
