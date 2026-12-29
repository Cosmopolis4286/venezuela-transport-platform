import { sharedMessages } from '../i18n/shared-messages.js';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales.js';
import { formatMoney, localTime, longDate, networkClock } from './network.js';
import type { TicketValidation } from './payments.js';

export interface TicketVerdict {
  /** Whether the passenger may board now. */
  ok: boolean;
  tone: 'success' | 'warning' | 'error';
  title: string;
  detail: string | null;
}

const VERDICT_TEXTS = {
  es: {
    valid: 'Boleto válido: puede abordar',
    collect: (amount: string) => `Cobra en efectivo ${amount} por toda la reserva.`,
    used: 'Este boleto ya se usó',
    usedAt: (time: string) => `Abordó a las ${time}. Verifica el documento.`,
    notPaid: 'Boleto no pagado',
    status: (status: string) => `Estado de la reserva: ${status}.`,
    other: 'Este boleto es para otra salida',
    leaves: (day: string, time: string) => `Sale el ${day} a las ${time}.`,
    notFound: 'Boleto no encontrado en esta empresa. Revisa el código y el puesto.',
    badRequest: 'Escribe el código de reserva (6 caracteres) y el número de puesto.',
  },
  en: {
    valid: 'Valid ticket: may board',
    collect: (amount: string) => `Collect ${amount} in cash for the whole booking.`,
    used: 'This ticket was already used',
    usedAt: (time: string) => `Boarded at ${time}. Check the ID document.`,
    notPaid: 'Ticket not paid',
    status: (status: string) => `Booking status: ${status}.`,
    other: 'This ticket is for another departure',
    leaves: (day: string, time: string) => `Leaves on ${day} at ${time}.`,
    notFound: 'Ticket not found in this company. Check the code and the seat.',
    badRequest: 'Enter the booking code (6 characters) and the seat number.',
  },
  'pt-BR': {
    valid: 'Bilhete válido: pode embarcar',
    collect: (amount: string) => `Cobre ${amount} em dinheiro por toda a reserva.`,
    used: 'Este bilhete já foi usado',
    usedAt: (time: string) => `Embarcou às ${time}. Verifique o documento.`,
    notPaid: 'Bilhete não pago',
    status: (status: string) => `Estado da reserva: ${status}.`,
    other: 'Este bilhete é para outra saída',
    leaves: (day: string, time: string) => `Sai em ${day} às ${time}.`,
    notFound: 'Bilhete não encontrado nesta empresa. Confira o código e o assento.',
    badRequest: 'Digite o código da reserva (6 caracteres) e o número do assento.',
  },
} as const;

/** What the inspector reads first after a scan. */
export function ticketVerdict(
  validation: TicketValidation,
  locale: Locale = DEFAULT_LOCALE,
): TicketVerdict {
  const t = VERDICT_TEXTS[locale];
  switch (validation.result) {
    case 'boarded':
      return {
        ok: true,
        tone: 'success',
        title: t.valid,
        // A seat reserved to pay on boarding (ADR-077): the driver collects it now.
        detail: validation.cashDue
          ? t.collect(formatMoney(validation.cashDue.amount, validation.cashDue.currency, locale))
          : null,
      };
    case 'already_boarded':
      return {
        ok: false,
        tone: 'warning',
        title: t.used,
        detail: validation.boardedAt ? t.usedAt(networkClock(validation.boardedAt)) : null,
      };
    case 'not_paid':
      return {
        ok: false,
        tone: 'error',
        title: t.notPaid,
        detail: t.status(
          sharedMessages(locale).bookingStatus[validation.bookingStatus].toLowerCase(),
        ),
      };
    case 'other_departure':
      return {
        ok: false,
        tone: 'error',
        title: t.other,
        detail: t.leaves(longDate(validation.departsAt, locale), localTime(validation.departsAt)),
      };
  }
}

/** Message for a failed validation request (404 = not this organization's ticket). */
export function ticketErrorMessage(
  status: number,
  fallback: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const t = VERDICT_TEXTS[locale];
  if (status === 404) return t.notFound;
  if (status === 400) return t.badRequest;
  return fallback;
}
