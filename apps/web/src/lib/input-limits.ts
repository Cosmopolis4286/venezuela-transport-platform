/**
 * Safety-net limits for form controls that don't set their own. They mirror the widest the API
 * accepts for each kind of field (emails 254, passwords 128), so a control without an explicit
 * `maxLength` still can't take a megabyte of text or a year 275760. Fields with a tighter API
 * limit set their own.
 */
export const TEXT_MAX_LENGTH: Record<string, number> = {
  text: 300,
  search: 100,
  email: 254,
  password: 128,
  tel: 30,
  url: 300,
};
export const TEXTAREA_MAX_LENGTH = 2000;
/** Widest decimal the API takes in money and rate fields (digits before and after the point). */
export const DECIMAL_PATTERN = String.raw`\d{1,12}(\.\d{1,6})?`;
export const DECIMAL_TITLE = 'Solo números, con punto decimal. Ejemplo: 2.30';
/** A phone number as people type it: optional +, digits, spaces, dashes, parentheses. */
export const PHONE_PATTERN = String.raw`\+?[\d\s()\-]{7,28}`;
export const PHONE_TITLE = 'Número de teléfono, por ejemplo +58 412 1234567';
/** Calendar bounds that rule out typos like year 0002 or 20266 without limiting real use. */
export const DATE_MIN = '2020-01-01';
export const DATE_MAX = '2100-12-31';

/** Default attributes for an `<input>` of `type`, only for the ones the caller left out. */
export function inputDefaults(props: {
  type?: string;
  inputMode?: string;
  maxLength?: number;
  min?: unknown;
  max?: unknown;
  pattern?: string;
  title?: string;
}): {
  maxLength?: number;
  min?: string;
  max?: string;
  pattern?: string;
  title?: string;
} {
  const type = props.type ?? 'text';
  const out: ReturnType<typeof inputDefaults> = {};
  if (props.maxLength === undefined && type in TEXT_MAX_LENGTH) {
    out.maxLength = TEXT_MAX_LENGTH[type];
  }
  if (props.inputMode === 'decimal' && props.pattern === undefined) {
    out.pattern = DECIMAL_PATTERN;
    out.title ??= props.title ?? DECIMAL_TITLE;
    if (props.maxLength === undefined) out.maxLength = 20;
  }
  if (type === 'tel' && props.pattern === undefined) {
    out.pattern = PHONE_PATTERN;
    out.title = props.title ?? PHONE_TITLE;
  }
  if (type === 'date' || type === 'datetime-local') {
    const suffix = type === 'date' ? '' : 'T00:00';
    if (props.min === undefined) out.min = `${DATE_MIN}${suffix}`;
    if (props.max === undefined) out.max = `${DATE_MAX}${type === 'date' ? '' : 'T23:59'}`;
  }
  return out;
}
