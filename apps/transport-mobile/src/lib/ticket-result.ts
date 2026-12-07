import {
  BOOKING_STATUS_LABELS,
  formatMoney,
  localTime,
  longDate,
  networkClock,
  type TicketValidation,
} from '@vtp/shared-types';

export interface TicketVerdict {
  /** Whether the passenger may board now. */
  ok: boolean;
  tone: 'success' | 'warning' | 'error';
  title: string;
  detail: string | null;
}

/** HH:MM in Venezuela for an instant (UTC−4, no daylight saving). */
/** What the inspector reads first after a scan. */
export function ticketVerdict(validation: TicketValidation): TicketVerdict {
  switch (validation.result) {
    case 'boarded':
      return {
        ok: true,
        tone: 'success',
        title: 'Boleto válido: puede abordar',
        // A seat reserved to pay on boarding (ADR-077): the driver collects it now.
        detail: validation.cashDue
          ? `Cobra en efectivo ${formatMoney(validation.cashDue.amount, validation.cashDue.currency)} por toda la reserva.`
          : null,
      };
    case 'already_boarded':
      return {
        ok: false,
        tone: 'warning',
        title: 'Este boleto ya se usó',
        detail: validation.boardedAt
          ? `Abordó a las ${networkClock(validation.boardedAt)}. Verifica el documento.`
          : null,
      };
    case 'not_paid':
      return {
        ok: false,
        tone: 'error',
        title: 'Boleto no pagado',
        detail: `Estado de la reserva: ${BOOKING_STATUS_LABELS[validation.bookingStatus].toLowerCase()}.`,
      };
    case 'other_departure':
      return {
        ok: false,
        tone: 'error',
        title: 'Este boleto es para otra salida',
        detail: `Sale el ${longDate(validation.departsAt)} a las ${localTime(validation.departsAt)}.`,
      };
  }
}

/** Spanish message for a failed validation request (404 = not this organization's ticket). */
export function ticketErrorMessage(status: number, fallback: string): string {
  if (status === 404) return 'Boleto no encontrado en esta empresa. Revisa el código y el puesto.';
  if (status === 400) return 'Escribe el código de reserva (6 caracteres) y el número de puesto.';
  return fallback;
}
