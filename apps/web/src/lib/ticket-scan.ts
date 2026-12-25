import { normalizePin, ticketIdFromQr, type ValidateTicketRequest } from '@vtp/shared-types';

/** The camera sees the same QR many times a second: a repeat inside this time is ignored. */
export const SCAN_REPEAT_MS = 4000;

/** Whether `data` is the code just read (the camera keeps seeing it while the screen is held up). */
export function isRepeatScan(
  last: { data: string; at: number } | null,
  data: string,
  now: number,
): boolean {
  return !!last && last.data === data && now - last.at < SCAN_REPEAT_MS;
}

/** The request for a code read by the camera or a reader, or null when it is not a ticket of ours. */
export function requestFromScan(data: string): ValidateTicketRequest | null {
  const text = data.trim();
  return ticketIdFromQr(text) ? { qr: text } : null;
}

const BOOKING_CODE = /^(VTP-?)?[A-Za-z0-9]{6}$/i;

/** The request for a booking code and seat typed by hand, or a Spanish reason it cannot be sent. */
export function requestFromTyped(
  code: string,
  seat: string,
): { request: ValidateTicketRequest } | { error: string } {
  const bookingCode = code.trim();
  const seatNumber = seat.trim();
  if (!BOOKING_CODE.test(bookingCode)) {
    return { error: 'El código de reserva tiene 6 caracteres (por ejemplo, VTP-7K3QXA).' };
  }
  if (!/^\d{1,3}[A-Za-z]?$/.test(seatNumber)) return { error: 'Escribe el número de puesto.' };
  return { request: { bookingCode, seatNumber } };
}

/** The request for the 4-digit PIN the passenger says aloud, on a given departure. */
export function requestFromPin(
  tripId: string,
  typed: string,
): { request: ValidateTicketRequest } | { error: string } {
  if (!tripId) return { error: 'Elige primero la salida.' };
  const pin = normalizePin(typed);
  if (!pin) return { error: 'El PIN tiene 4 dígitos.' };
  return { request: { tripId, pin } };
}
