/**
 * The registration form's draft, kept in this browser only (never sent anywhere) so that closing
 * the tab or losing the connection halfway does not lose what was typed. It holds business data
 * (RIF, names, contact), no passwords; it is erased when the form is sent and put back if the server refuses it.
 */
export const DRAFT_KEY = 'vtp:organization-draft';
const FIELDS = [
  'type',
  'rif',
  'legalName',
  'tradeName',
  'phone',
  'email',
  'state',
  'city',
] as const;
/** A draft older than this is not offered any more. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface Draft {
  step: number;
  savedAt: number;
  values: Partial<Record<(typeof FIELDS)[number], string>>;
}

export function readDraft(now = Date.now()): Draft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Draft;
    if (typeof draft.savedAt !== 'number' || now - draft.savedAt > MAX_AGE_MS) return null;
    // Only the type chosen on its own is not worth offering back.
    const typed = FIELDS.filter((name) => name !== 'type' && draft.values?.[name]);
    return typed.length > 0 ? draft : null;
  } catch {
    return null;
  }
}

export function saveDraft(form: HTMLFormElement, step: number): void {
  try {
    const data = new FormData(form);
    const values: Draft['values'] = {};
    for (const name of FIELDS) {
      const value = data.get(name);
      if (typeof value === 'string' && value.trim()) values[name] = value;
    }
    const draft: Draft = { step, savedAt: Date.now(), values };
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Private mode or a full disk: the form still works without a draft.
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to erase.
  }
}

/**
 * Puts a draft back into the form through the same events the person's typing would fire, so the
 * controlled parts (type cards, RIF mask, state list) follow.
 */
export function applyDraft(form: HTMLFormElement, draft: Draft): void {
  for (const name of FIELDS) {
    const value = draft.values[name];
    if (!value) continue;
    if (name === 'type') {
      form
        .querySelector<HTMLInputElement>(`input[name="type"][value="${CSS.escape(value)}"]`)
        ?.click();
      continue;
    }
    const control = form.elements.namedItem(name);
    if (control instanceof HTMLInputElement) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(control, value);
      control.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (control instanceof HTMLSelectElement) {
      control.value = value;
      control.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
}
