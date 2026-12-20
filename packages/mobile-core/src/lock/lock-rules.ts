/** How long the app may stay in the background before it asks for the fingerprint or PIN again. */
export const LOCK_GRACE_MS = 60_000;

/**
 * Whether the app must lock. `leftAt` is when it went to the background (null while it is open).
 * A cold start has no `leftAt` memory: the caller passes `coldStart`.
 */
export function shouldLock(input: {
  enabled: boolean;
  secured: boolean;
  coldStart: boolean;
  leftAt: number | null;
  now: number;
}): boolean {
  // Without a screen lock on the phone there is nothing to ask for: never lock the person out.
  if (!input.enabled || !input.secured) return false;
  if (input.coldStart) return true;
  return input.leftAt !== null && input.now - input.leftAt >= LOCK_GRACE_MS;
}

export type BiometricKind = 'face' | 'fingerprint' | 'iris' | 'any';

/**
 * What the phone can read, from `supportedAuthenticationTypesAsync` (1 fingerprint, 2 face,
 * 3 iris): the lock screen names it ("Face ID", "tu huella"). Several kinds, or none known: `any`.
 */
export function biometricKindOf(types: readonly number[]): BiometricKind {
  const kinds = new Set<BiometricKind>();
  for (const type of types) {
    if (type === 1) kinds.add('fingerprint');
    else if (type === 2) kinds.add('face');
    else if (type === 3) kinds.add('iris');
  }
  return kinds.size === 1 ? [...kinds][0]! : 'any';
}
