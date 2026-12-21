import type { FormState } from '@/lib/form-state';

/** Errors Next uses to navigate (redirect, not-found, …): they must reach the framework untouched. */
function isNavigation(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return (
    typeof digest === 'string' && /^NEXT_(REDIRECT|HTTP_ERROR_FALLBACK|NOT_FOUND)/.test(digest)
  );
}

/**
 * Wraps a form Server Action so that a failed request (no network, a dropped connection, a server
 * error) becomes an error message next to the form instead of the page's error screen, which
 * would throw away what the person typed. Navigation errors are rethrown.
 */
export function guardAction(
  action: (state: FormState, form: FormData) => Promise<FormState>,
  failed: () => string,
): (state: FormState, form: FormData) => Promise<FormState> {
  return async (state, form) => {
    try {
      return await action(state, form);
    } catch (error) {
      if (isNavigation(error)) throw error;
      return { error: failed() };
    }
  };
}
