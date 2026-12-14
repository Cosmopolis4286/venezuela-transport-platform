import type { TextInputProps } from 'react-native';

/**
 * Typing rules for text fields, so a wrong character never gets in: a decimal field takes digits
 * and one point, a phone field digits and `+ - ( )`, a date field is formatted as `YYYY-MM-DD`
 * while typing. They are conveniences; the API still validates everything.
 */

/** Digits and a single decimal point (a comma becomes a point), at most `decimals` after it. */
export function sanitizeDecimal(text: string, decimals = 6): string {
  const cleaned = text.replace(',', '.').replace(/[^\d.]/g, '');
  const [whole = '', ...rest] = cleaned.split('.');
  if (rest.length === 0) return whole;
  return `${whole}.${rest.join('').slice(0, decimals)}`;
}

export function sanitizeDigits(text: string): string {
  return text.replace(/\D/g, '');
}

export function sanitizePhone(text: string): string {
  return text.replace(/[^\d+()\-\s]/g, '').replace(/(?!^)\+/g, '');
}

/** `19900421` or `1990-04-21` while typing → `1990-04-21` (dashes added after year and month). */
export function maskDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

/** `0630` or `06:30` while typing → `06:30`. */
export function maskTime(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 4);
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

export type FieldMask = 'date' | 'time';

/** The widest each kind of field may be unless the screen sets its own `maxLength`. */
export function defaultMaxLength(
  props: Pick<TextInputProps, 'keyboardType' | 'secureTextEntry' | 'multiline'>,
  mask?: FieldMask,
): number {
  if (mask === 'date') return 10;
  if (mask === 'time') return 5;
  if (props.secureTextEntry) return 128;
  if (props.multiline) return 2000;
  switch (props.keyboardType) {
    case 'email-address':
      return 254;
    case 'phone-pad':
      return 30;
    case 'decimal-pad':
      return 20;
    case 'number-pad':
    case 'numeric':
      return 12;
    default:
      return 300;
  }
}

/** The text change handler a field should use, given its keyboard and mask. */
export function sanitizerFor(
  props: Pick<TextInputProps, 'keyboardType' | 'secureTextEntry'>,
  mask?: FieldMask,
): ((text: string) => string) | null {
  if (mask === 'date') return maskDate;
  if (mask === 'time') return maskTime;
  if (props.secureTextEntry) return null;
  switch (props.keyboardType) {
    case 'decimal-pad':
      return sanitizeDecimal;
    case 'number-pad':
      return sanitizeDigits;
    case 'phone-pad':
      return sanitizePhone;
    default:
      return null;
  }
}
