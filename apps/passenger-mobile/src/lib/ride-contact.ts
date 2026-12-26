/**
 * A phone the driver can call. The server checks it for real (`normalizePhone`); this only keeps
 * obviously wrong text (letters, 3 digits) from being sent: 10 to 13 digits, `+` and spaces allowed.
 */
export function phoneLooksValid(text: string): boolean {
  const trimmed = text.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '').length;
  return digits >= 10 && digits <= 13;
}

/**
 * Whether the form must ask for a phone: the driver only gets the passenger's number when the
 * account has a verified one, so a guest or an e-mail account has to type it.
 */
export function mustAskPhone(user: { phoneVerified: boolean } | null | undefined): boolean {
  return !user || !user.phoneVerified;
}

/** The phone is fine to send: required when `mustAskPhone`, optional (but valid) otherwise. */
export function contactPhoneOk(text: string, required: boolean): boolean {
  if (!text.trim()) return !required;
  return phoneLooksValid(text);
}
