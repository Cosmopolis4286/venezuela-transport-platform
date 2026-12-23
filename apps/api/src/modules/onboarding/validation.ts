import { normalizePlate as plateWithoutSeparators, plateProblem } from '@vtp/shared-types';

export { ageOn, normalizeDocumentNumber } from '@vtp/shared-types';

/** Venezuelan plates (`AB123CD`, `ABC12D`, …), normalized like fleet vehicles; null if invalid. */
export function normalizePlate(input: string): string | null {
  return plateProblem(input) ? null : plateWithoutSeparators(input);
}

/** Keeps a displayable, harmless file name (no paths, control characters or huge strings). */
export function sanitizeFileName(input: string): string {
  const base = input.split(/[\\/]/).pop() ?? '';
  // Control characters are matched on purpose: they must never reach headers or UIs.
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f"<>]/g, '').trim();
  return (clean || 'documento').slice(0, 120);
}
