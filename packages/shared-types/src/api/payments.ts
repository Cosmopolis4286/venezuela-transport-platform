import type { TripPackStatus } from './trip-packs.js';
import { DEFAULT_LOCALE, INTL_LOCALES, type Locale } from '../i18n/locales.js';
import { SHARED_MESSAGES } from '../i18n/shared-messages.js';
import type { Currency, StopSummary } from './network.js';
import type { BookingStatus } from './bookings.js';

/**
 * Payments (ADR-018, ADR-027). Passengers pay the platform. A provider adapter confirms each
 * method automatically, or (`manual` provider) the payer reports the transfer and platform staff
 * verify it. Fares are priced in USD or VES and converted with the rate the operator sets.
 */

export const PAYMENT_METHODS = ['pago_movil', 'bank_transfer', 'pix', 'usdt'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * Which methods may be used (ADR-103). The platform allows or blocks each one for everybody, and
 * for each organization on top of that; a method is offered only when neither blocks it and an
 * account is active. Cash (paying on boarding, ADR-077) is not a method here: it is always on.
 */
export interface PaymentMethodRule {
  method: PaymentMethod;
  /** The platform's setting (true when nothing was ever set). */
  platformEnabled: boolean;
  /** The organization's own setting; null when it has none (and for the platform's own list). */
  organizationEnabled: boolean | null;
  /** The organization itself stopped using a method the platform released (ADR-110). */
  organizationDisabled: boolean;
  /** What applies after all: platform on, not held by an admin, not turned off by the organization. */
  allowed: boolean;
}

export interface ChooseOrganizationMethodRequest {
  use: boolean;
}

export interface SetPaymentMethodRuleRequest {
  enabled: boolean;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> =
  SHARED_MESSAGES.es.paymentMethod;

/** Currencies money is received in. USDT is valued 1:1 against the US dollar. */
export const PAYMENT_CURRENCIES = ['VES', 'BRL', 'USDT'] as const;
export type PaymentCurrency = (typeof PAYMENT_CURRENCIES)[number];

/**
 * The platform's rates (trip packs) older than this are not used: the method that needs one is
 * not offered until an admin saves the rates again, so packs are never sold at a stale rate.
 */
export const PLATFORM_RATE_MAX_HOURS = 24;

export const PAYMENT_METHOD_CURRENCY: Record<PaymentMethod, PaymentCurrency> = {
  pago_movil: 'VES',
  bank_transfer: 'VES',
  pix: 'BRL',
  usdt: 'USDT',
};

/**
 * `pending` → waiting for the money. `reported` → (manual) the payer says they paid and gave the
 * operation number; staff verify it. `confirmed` → received in time, the booking is confirmed.
 * `rejected` → (manual) staff did not find the money; the payer may try again. `cancelled` →
 * replaced by another method, or the booking ended unpaid. `refund_due` → money arrived but the
 * booking could no longer be confirmed (or the amount was wrong): it goes back. `refunded` →
 * platform staff sent a `refund_due` payment back to the payer.
 */
export const PAYMENT_STATUSES = [
  'pending',
  'reported',
  'confirmed',
  'rejected',
  'cancelled',
  'refund_due',
  'refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> =
  SHARED_MESSAGES.es.paymentStatus;

// --- Exchange rates ----------------------------------------------------------------------------

/** Currencies a payment can be converted to, in units per US dollar. */
export const RATE_CURRENCIES = ['VES', 'BRL'] as const;
export type RateCurrency = (typeof RATE_CURRENCIES)[number];

/**
 * Currencies operators and the platform still set by hand. Bolívares always use the BCV's
 * official rate, fetched automatically (ADR-048).
 */
/**
 * A hand-set rate cannot move more than this percent from the saved one in a single save
 * (ADR-215): it catches a wrong digit; a real shift is reached in steps, each one audited.
 */
export const RATE_MAX_CHANGE_PERCENT = 50;

export const MANUAL_RATE_CURRENCIES = ['BRL'] as const satisfies readonly RateCurrency[];
export type ManualRateCurrency = (typeof MANUAL_RATE_CURRENCIES)[number];

/**
 * The BCV rate is published once per business day; with weekends and holidays the newest one can
 * be a few days old. Older than this, bolívar payments are not offered until it is updated.
 */
export const BCV_RATE_MAX_AGE_DAYS = 5;

/**
 * The official real rate (PIX), fetched by the API from Brazil's central bank (PTAX) or, when it
 * fails, from Frankfurter (ADR-227). Older than this, the rate set by hand is used instead.
 */
export const BRL_RATE_SOURCES = ['ptax', 'frankfurter'] as const;
export type BrlRateSource = (typeof BRL_RATE_SOURCES)[number];

export const BRL_RATE_SOURCE_LABELS: Record<BrlRateSource, string> = {
  ptax: 'PTAX del Banco Central do Brasil',
  frankfurter: 'Frankfurter (respaldo)',
};

/** PTAX is published on business days only; a long weekend leaves it a few days old. */
export const BRL_RATE_MAX_AGE_DAYS = 5;

export interface BrlRate {
  /** The day the rate applies from (YYYY-MM-DD, Venezuelan time). */
  date: string;
  /** Reais per US dollar, e.g. `"5.432100"`. */
  unitsPerUsd: string;
  source: BrlRateSource;
  updatedAt: string;
}

/** One day of an official rate, with how much it moved from the previous day shown (ADR-277). */
export interface RateHistoryPoint {
  date: string;
  unitsPerUsd: string;
  /** Percent change from the previous day with a rate, e.g. `0.42`; null for the oldest point. */
  changePct: number | null;
}

/** The official rate of one currency: its days (newest first) and the moves that matter. */
export interface RateHistorySeries {
  currency: 'VES' | 'BRL';
  points: RateHistoryPoint[];
  /** Percent change of the latest rate against the one a day, 7 days and 30 days before. */
  changeDayPct: number | null;
  change7Pct: number | null;
  change30Pct: number | null;
}

/** `GET /exchange-rates/history`: the BCV and PTAX rates by day (public). */
export interface RateHistory {
  series: RateHistorySeries[];
}

export interface BrlSyncResult {
  ok: boolean;
  rate: BrlRate | null;
  /** One line per source that failed, with its reason. */
  errors: string[];
}

/**
 * `GET /payments/available-methods?organizationId=&currency=` (public): the online methods a
 * buyer of that operator's fares (in `currency`) can use right now (ADR-229), worked out before
 * the seats are held so nobody finds out at the payment step that there is nothing to pay with.
 */
export interface AvailablePaymentMethods {
  methods: PaymentMethod[];
}

/**
 * `GET /admin/payment-collection-gaps` (staff): who cannot receive online payments right now,
 * because a collector has no active account. Cash on boarding does not depend on this.
 */
export interface PaymentCollectionGaps {
  /** The platform collects for most operators and has no active account of its own. */
  platformHasNoAccounts: boolean;
  /** Operators that collect with their own accounts (ADR-027) and have none active. */
  operators: { id: string; name: string }[];
}

export interface ExchangeRate {
  currency: RateCurrency;
  /** Decimal with up to four places, e.g. `"36.5000"` bolívares per dollar. */
  unitsPerUsd: string;
  updatedAt: string;
}

/**
 * `PUT /organizations/:id/exchange-rates` replaces every rate set by hand (only
 * `MANUAL_RATE_CURRENCIES`); omitted currencies are removed.
 */
export interface ReplaceExchangeRatesRequest {
  rates: { currency: ManualRateCurrency; unitsPerUsd: string }[];
}

// --- Payments ----------------------------------------------------------------------------------

/** One way to pay a held booking, with the amount already converted. */
export interface PaymentOption {
  method: PaymentMethod;
  amount: string;
  currency: PaymentCurrency;
  /** Units of `currency` per unit of the fare currency, when a conversion was needed. */
  rate: string | null;
}

/** `POST /me/bookings/:bookingId/payments` */
export interface CreatePaymentRequest {
  method: PaymentMethod;
}

export interface Payment {
  id: string;
  /** What is being paid: a booking, a trip pack or a tourism booking (exactly one is set). */
  bookingId: string | null;
  tripPackId: string | null;
  tourismBookingId: string | null;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: string;
  currency: PaymentCurrency;
  rate: string | null;
  /** The payer writes it in the transfer concept / memo so the payment can be matched. */
  reference: string;
  /**
   * Where to send the money, as label/value pairs to display in order. `label` is in Spanish;
   * `key` names it so an app can show it in the passenger's language (ADR-173), `null` when the
   * label is not one we know (show `label` as is).
   */
  instructions: { key: PaymentInstructionKey | null; label: string; value: string }[];
  /** True when the simulated provider is active: the app may offer to simulate the payment. */
  simulated: boolean;
  /** True when people verify it: after paying, the payer reports the operation number. */
  manual: boolean;
  /** (manual) The operation number the payer reported, and when. */
  payerReference: string | null;
  /** The payment provider's transaction identifier, when it supplies one. */
  providerReference?: string | null;
  /** The amount the provider actually received, before any refund. */
  receivedAmount?: string | null;
  reportedAt: string | null;
  /** (manual) Why staff rejected it. */
  rejectionReason: string | null;
  expiresAt: string | null;
  confirmedAt: string | null;
  /** For `refund_due` / `refunded`: what goes (or went) back to the payer. */
  refundAmount: string | null;
  /** When the main refund was sent, and its bank reference. */
  refundedAt?: string | null;
  refundReference?: string | null;
  /** Excess money returned without changing the payment status. */
  excessAmount?: string | null;
  excessRefundedAt?: string | null;
  excessRefundReference?: string | null;
  createdAt: string;
}

/** `POST /me/payments/:paymentId/report` — "I paid": the bank operation number or transaction hash. */
export interface ReportPaymentRequest {
  operationNumber: string;
}

/**
 * While a reported payment waits for verification, the seats stay held this long (never past the
 * departure). A rejection gives the payer a fresh hold of `BOOKING_HOLD_MINUTES` to try again.
 */
export const PAYMENT_REVIEW_HOLD_HOURS = 6;

/**
 * How many bookings of one person can have their seats kept for review at once (ADR-166). From
 * the next one on, reporting still records the payment but the hold keeps its normal time, so a
 * made-up operation number cannot keep many seats off sale for hours.
 */
export const MAX_REVIEW_HOLDS_PER_USER = 2;

// --- Receiving accounts (manual provider) -------------------------------------------------------

/** The lines of the payment instructions, so the apps can translate their labels (ADR-173). */
export const PAYMENT_INSTRUCTION_KEYS = [
  'bank',
  'phone',
  'document',
  'account',
  'holder',
  'pixKey',
  'pixHolder',
  'network',
  'address',
  'memo',
  'reference',
] as const;
export type PaymentInstructionKey = (typeof PAYMENT_INSTRUCTION_KEYS)[number];

/** The Spanish labels stored with each payment, by line; old payments carry only the label. */
const INSTRUCTION_LABEL_KEYS: Record<string, PaymentInstructionKey> = {
  Banco: 'bank',
  Teléfono: 'phone',
  'RIF o cédula': 'document',
  RIF: 'document',
  Cuenta: 'account',
  Titular: 'holder',
  'Chave PIX': 'pixKey',
  Favorecido: 'pixHolder',
  Red: 'network',
  Dirección: 'address',
  Memo: 'memo',
  'Concepto o referencia': 'reference',
};

/** Which instruction line a stored Spanish label is, or null for one we do not know. */
export function instructionKeyOf(label: string): PaymentInstructionKey | null {
  return INSTRUCTION_LABEL_KEYS[label] ?? null;
}

/** What each method's account needs, in display order; the labels are shown to payers as-is. */
export const PAYMENT_ACCOUNT_FIELDS: Record<PaymentMethod, { key: string; label: string }[]> = {
  pago_movil: [
    { key: 'bank', label: 'Banco' },
    { key: 'phone', label: 'Teléfono' },
    { key: 'document', label: 'RIF o cédula' },
  ],
  bank_transfer: [
    { key: 'bank', label: 'Banco' },
    { key: 'account', label: 'Cuenta' },
    { key: 'holder', label: 'Titular' },
    { key: 'document', label: 'RIF o cédula' },
  ],
  pix: [
    { key: 'key', label: 'Chave PIX' },
    { key: 'holder', label: 'Favorecido' },
  ],
  usdt: [
    { key: 'network', label: 'Red' },
    { key: 'address', label: 'Dirección' },
  ],
};

/** An account the platform receives one method's money in. */
export interface PaymentAccount {
  method: PaymentMethod;
  fields: Record<string, string>;
  /** Inactive accounts are kept but the method is not offered. */
  active: boolean;
  updatedAt: string;
}

/** `PUT /admin/payment-accounts/:method` */
export interface PaymentAccountInput {
  fields: Record<string, string>;
  active: boolean;
}

/** Hints shown under each field of the account form (the same rules `paymentAccountProblem` checks). */
export const PAYMENT_ACCOUNT_HINTS: Partial<Record<PaymentMethod, Record<string, string>>> = {
  pago_movil: {
    bank: 'Empieza por el código de 4 dígitos, por ejemplo 0102 – Banco de Venezuela.',
    phone: '11 dígitos, por ejemplo 0414-1234567.',
    document: 'Por ejemplo V-12345678 o J-12345678-9.',
  },
  bank_transfer: {
    bank: 'Empieza por el código de 4 dígitos, por ejemplo 0105 – Mercantil.',
    account: '20 dígitos; los 4 primeros son el código del banco.',
    holder: 'Nombre completo o razón social, como está en el banco.',
    document: 'Por ejemplo V-12345678 o J-12345678-9.',
  },
  pix: {
    key: 'Correo, CPF (11 dígitos), CNPJ (14), teléfono con +55 o chave aleatória.',
    holder: 'Nombre del titular de la chave.',
  },
  usdt: {
    network: 'Por ejemplo TRON (TRC-20), Ethereum (ERC-20) o BSC (BEP-20).',
    address: 'Cópiala del monedero, sin espacios: TRON empieza por T; Ethereum y BSC por 0x.',
  },
};

/** A PIX key: e-mail, CPF, CNPJ, phone with +55, or a random key (a UUID). */
function isPixKey(key: string): boolean {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) return true;
  if (/^\+55[\d\s()-]{10,16}$/.test(key)) return digitsOf(key).length >= 12;
  return (
    /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(key) || /^\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}$/.test(key)
  );
}

const hasControl = (value: string) => [...value].some((c) => c < ' ' || c === '\u007f');
const digitsOf = (value: string) => value.replace(/\D/g, '');

/**
 * Why an account's fields are invalid (in Spanish, for whoever fills the form), or null. Every
 * field of the method is required (1–120 characters, no line breaks) and the ones people mistype
 * most are checked by format: a Pago móvil phone, a RIF or cédula, a 20-digit bank account.
 */
export function paymentAccountProblem(
  method: PaymentMethod,
  fields: Record<string, string>,
): string | null {
  const defs = PAYMENT_ACCOUNT_FIELDS[method];
  const keys = defs.map((f) => f.key);
  const extra = Object.keys(fields).filter((k) => !keys.includes(k));
  if (extra.length) return `Campos desconocidos: ${extra.join(', ')}.`;
  for (const { key, label } of defs) {
    const value = fields[key]?.trim() ?? '';
    if (!value) return `Falta el dato «${label}».`;
    if (value.length > 120) return `«${label}» admite hasta 120 caracteres.`;
    if (hasControl(value)) return `«${label}» no puede tener saltos de línea.`;
  }
  const value = (key: string) => fields[key]!.trim();
  if (method === 'pago_movil' || method === 'bank_transfer') {
    if (!/^\d{4}(\D|$)/.test(value('bank'))) {
      return 'El banco debe empezar por su código de 4 dígitos, por ejemplo 0102 – Banco de Venezuela.';
    }
  }
  if (method === 'bank_transfer' || method === 'pix') {
    const holder = value('holder');
    if (holder.length < 3 || !/\p{L}/u.test(holder)) {
      return 'El titular debe ser un nombre o una razón social (al menos 3 caracteres, con letras).';
    }
  }
  if (method === 'pago_movil' || method === 'bank_transfer') {
    if (!/^[VEJGPvejgp]?[-\s]?\d[\d.\-\s]{0,14}$/.test(value('document'))) {
      return 'El RIF o la cédula solo lleva una letra (V, E, J, G o P) y números, por ejemplo V-12345678.';
    }
  }
  if (method === 'pago_movil') {
    const phone = digitsOf(value('phone'));
    if (phone.length !== 11 || !phone.startsWith('04')) {
      return 'El teléfono debe tener 11 dígitos y empezar por 04, por ejemplo 0414-1234567.';
    }
  }
  if (method === 'bank_transfer') {
    const account = value('account').replace(/[\s-]/g, '');
    if (!/^\d{20}$/.test(account)) return 'La cuenta bancaria debe tener 20 dígitos.';
    if (account.slice(0, 4) !== value('bank').slice(0, 4)) {
      return 'Los 4 primeros dígitos de la cuenta deben ser el código del banco.';
    }
  }
  if (method === 'pix' && !isPixKey(value('key'))) {
    return 'La chave PIX debe ser un correo, un CPF (11 dígitos), un CNPJ (14), un teléfono con +55 o una chave aleatória.';
  }
  if (method === 'usdt') {
    const address = value('address');
    if (!/^[A-Za-z0-9]+$/.test(address))
      return 'La dirección solo lleva letras y números, sin espacios.';
    const network = value('network').toLowerCase();
    if (/tron|trc/.test(network) && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) {
      return 'Una dirección TRON (TRC-20) empieza por T y tiene 34 caracteres.';
    }
    if (/eth|erc|bsc|bep|binance|polygon|matic|arbitrum|optimism|base/.test(network)) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
        return 'Una dirección de esa red empieza por 0x y tiene 42 caracteres.';
      }
    } else if (address.length < 20 || address.length > 128) {
      return 'La dirección no parece completa: revisa que la copiaste entera.';
    }
  }
  return null;
}

// --- Verification (manual provider) -------------------------------------------------------------

/** `GET /admin/payments/review` — a reported payment waiting for staff. */
export interface PaymentReview {
  payment: Payment;
  /** Null for a trip pack payment (`tripPack`). */
  booking: {
    id: string;
    code: string;
    status: BookingStatus;
    route: string;
    departsAt: string;
    /** Until when the seats stay held. */
    expiresAt: string | null;
  } | null;
  /** A trip pack the platform sells; null for a booking. */
  tripPack: { id: string; code: string; description: string; status: TripPackStatus } | null;
  /** A tourism booking the platform sells (ADR-262); null otherwise. */
  tourismBooking: { id: string; code: string; description: string; status: string } | null;
  /** Null for trip packs and tourism: the platform sells them. */
  operator: { id: string; name: string } | null;
  payer: { name: string; email: string | null; phone: string | null };
}

/** `POST /admin/payments/:paymentId/confirm` — what actually arrived (default: the amount due). */
export interface ConfirmPaymentRequest {
  receivedAmount?: string;
}

/** `POST /admin/payments/:paymentId/reject` */
export interface RejectPaymentRequest {
  reason: string;
}

// --- Tickets -----------------------------------------------------------------------------------

/** Prefix of the QR payload of a ticket: `VTP1.<ticket id>`. */
export const TICKET_QR_PREFIX = 'VTP1.';

/**
 * `POST /organizations/:id/tickets/validate` — the scanned QR payload, or the booking code and
 * seat typed by hand when the passenger's screen cannot be read.
 */
export type ValidateTicketRequest =
  | { qr: string }
  | { bookingCode: string; seatNumber: string }
  /** The 4-digit PIN the passenger says aloud, on the driver's trip (ADR-052). */
  | { tripId: string; pin: string };

/** A ticket PIN: 4 digits, unique among the active tickets of one departure (ADR-052). */
export const TICKET_PIN_PATTERN = /^\d{4}$/;

/** The PIN as typed (spaces or dashes removed), or null if it is not 4 digits. */
export function normalizePin(typed: string): string | null {
  const pin = typed.replace(/[\s-]/g, '');
  return TICKET_PIN_PATTERN.test(pin) ? pin : null;
}

/**
 * `boarded` → valid, marked as boarded now. `already_boarded` → used before (see `boardedAt`).
 * `not_paid` → the booking is not confirmed (held, cancelled, expired). `other_departure` → the
 * passenger boards more than 12 hours away from now. Only `boarded` lets the passenger on.
 */
export const TICKET_RESULTS = [
  'boarded',
  'already_boarded',
  'not_paid',
  'other_departure',
] as const;
export type TicketResult = (typeof TICKET_RESULTS)[number];

export interface TicketValidation {
  result: TicketResult;
  /** When the passenger boarded; null when they have not. */
  boardedAt: string | null;
  bookingCode: string;
  bookingStatus: BookingStatus;
  seatNumber: string;
  passengerName: string;
  documentNumber: string;
  /** Under 18: ask for the representative's authorization before letting them in (ADR-247). */
  minor: boolean;
  /** The buyer declared that authorization when booking. */
  minorAuthorized: boolean;
  route: { id: string; name: string };
  serviceDate: string;
  departsAt: string;
  from: StopSummary;
  to: StopSummary;
  /** To collect in cash from this booking when boarding (ADR-077); null when it is paid. */
  cashDue: { amount: string; currency: Currency } | null;
}

// --- Boarding without signal (ADR-049) -------------------------------------------------------

/** A ticket is accepted from 12 hours before to 12 hours after the passenger's boarding time. */
export const BOARDING_WINDOW_MS = 12 * 3600_000;
/** An open ticket (frequency service) is accepted from 1 hour before the first unit to the last. */
export const OPEN_TICKET_EARLY_MS = 3600_000;

/**
 * Whether `now` falls in the ticket's boarding window: the same rule in the API and in the
 * driver's phone when it checks tickets without signal. Times in milliseconds.
 */
export function inBoardingWindow(
  ticket: { departsAt: number; arrivesAt: number },
  open: boolean,
  now: number,
): boolean {
  if (open) return now >= ticket.departsAt - OPEN_TICKET_EARLY_MS && now <= ticket.arrivesAt;
  return Math.abs(now - ticket.departsAt) <= BOARDING_WINDOW_MS;
}

const TICKET_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The ticket id in a QR payload (`VTP1.<id>`), or null when it is not a ticket of ours. */
export function ticketIdFromQr(payload: string): string | null {
  const value = payload.trim();
  const id = value.startsWith(TICKET_QR_PREFIX) ? value.slice(TICKET_QR_PREFIX.length) : '';
  return TICKET_ID.test(id) ? id.toLowerCase() : null;
}

/** `vtp-7k3qxa`, `VTP7K3QXA` or `7K3QXA` → `VTP-7K3QXA`; null if it cannot be a booking code. */
export function normalizeBookingCode(input: string): string | null {
  const bare = input
    .trim()
    .toUpperCase()
    .replace(/^VTP-?/, '');
  return /^[A-Z0-9]{6}$/.test(bare) ? `VTP-${bare}` : null;
}

/** How long ahead the driver's phone keeps tickets for checking them without signal. */
export const OFFLINE_TICKETS_AHEAD_HOURS = 24;

/**
 * One ticket as the driver's phone keeps it to check without signal
 * (`GET /organizations/:id/tickets/offline`). Only what the check needs: the ID number is masked.
 */
export interface OfflineTicket {
  /** The id in the QR. */
  ticketId: string;
  /** The departure, to check a PIN on the driver's trip (ADR-052). */
  tripId: string;
  /** 4 digits; null on tickets issued before PINs existed. */
  pin: string | null;
  /** To collect in cash when this passenger boards (ADR-077); null when it is paid. */
  cashDue: { amount: string; currency: Currency } | null;
  bookingCode: string;
  seatNumber: string;
  passengerName: string;
  /** Only the last digits, e.g. `V-•••5678`. */
  documentHint: string;
  /** Under 18 (ADR-247): the driver asks for the authorization. */
  minor: boolean;
  minorAuthorized: boolean;
  route: { id: string; name: string };
  serviceDate: string;
  /** Network ISO times of the passenger's boarding window. */
  departsAt: string;
  arrivesAt: string;
  /** An open ticket of a frequency service (ADR-032). */
  open: boolean;
  from: StopSummary;
  to: StopSummary;
  /** Already boarded when the list was made. */
  boardedAt: string | null;
}

export interface OfflineTicketList {
  generatedAt: string;
  tickets: OfflineTicket[];
}

/** A ticket the phone let board without signal, sent when the signal is back. */
export interface OfflineBoarding {
  ticketId: string;
  /** When it was scanned (ISO). */
  boardedAt: string;
}

/** `POST /organizations/:id/tickets/offline-boardings` */
export interface OfflineBoardingsRequest {
  boardings: OfflineBoarding[];
  /**
   * The installation that scanned them (ADR-193): a random id the app keeps in secure storage.
   * Boardings without it, or from a device the line has not approved, are accepted but reviewed.
   */
  deviceId?: string;
  /** A name for the device the line recognises (e.g. "android 15"). */
  deviceLabel?: string;
}

export const OFFLINE_BOARDING_RESULTS = [
  'boarded',
  'already_boarded',
  'not_paid',
  'not_found',
  /** The reported time is outside the ticket's boarding window (ADR-185). */
  'outside_window',
  /** The device was revoked by the line: the boarding is not accepted (ADR-193). */
  'device_revoked',
] as const;
export type OfflineBoardingResult = (typeof OFFLINE_BOARDING_RESULTS)[number];

export interface OfflineBoardingOutcome {
  ticketId: string;
  result: OfflineBoardingResult;
}

/**
 * Found when the boardings checked without signal reach the API: a ticket another unit or driver
 * had already used (`double_use`), one whose booking was cancelled meanwhile (`not_paid`), or one
 * whose reported time falls outside its boarding window (`outside_window`, ADR-185).
 * The line reviews them in its portal.
 */
export const BOARDING_ISSUE_KINDS = [
  'double_use',
  'not_paid',
  'outside_window',
  /** Scanned from a device the line has not approved (accepted, to review; ADR-193). */
  'unknown_device',
  /** Scanned from a revoked device (not accepted; ADR-193). */
  'device_revoked',
] as const;
export type BoardingIssueKind = (typeof BOARDING_ISSUE_KINDS)[number];

export const BOARDING_ISSUE_LABELS: Record<BoardingIssueKind, string> = {
  double_use: 'Usado dos veces',
  not_paid: 'Reserva cancelada',
  outside_window: 'Fuera del horario de abordaje',
  unknown_device: 'Teléfono sin aprobar',
  device_revoked: 'Teléfono revocado',
};

/** `GET /organizations/:id/tickets/boarding-issues?date=` */
export interface BoardingIssue {
  id: string;
  kind: BoardingIssueKind;
  bookingCode: string;
  seatNumber: string;
  passengerName: string;
  route: { id: string; name: string };
  serviceDate: string;
  /** The first, accepted boarding (null for `not_paid`). */
  first: { boardedAt: string; driverName: string | null } | null;
  /** The boarding reported without signal. */
  second: { boardedAt: string; driverName: string | null };
  createdAt: string;
}

/** "US$ 35,00", "Bs. 1.277,50", "R$ 175,00", "35,00 USDT" */
export function formatPaymentAmount(
  amount: string,
  currency: PaymentCurrency | Currency,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const value = new Intl.NumberFormat(INTL_LOCALES[locale], {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount));
  switch (currency) {
    case 'USD':
      return `US$ ${value}`;
    case 'VES':
      return `Bs. ${value}`;
    case 'BRL':
      return `R$ ${value}`;
    case 'USDT':
      return `${value} USDT`;
  }
}
