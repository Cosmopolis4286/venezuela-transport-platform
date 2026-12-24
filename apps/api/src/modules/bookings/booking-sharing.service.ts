import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  longDate,
  localTime,
  localeSegment,
  notificationMessages,
  type Booking,
  type EmailTicketsRequest,
  type LookupBookingRequest,
} from '@vtp/shared-types';
import { and, eq, gt, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { MAILER, type Mailer } from '../../mail/mailer.js';
import { AuditService } from '../audit/audit.service.js';
import { auditEvents } from '../audit/audit.schema.js';
import type { RequestMeta } from '../identity/sessions.service.js';
import { bookingPassengers, bookings } from './bookings.schema.js';
import { BookingsService, normalizeBookingCode } from './bookings.service.js';

/** E-mails of one booking's tickets a day: enough to share, too few to be used to spam. */
export const TICKET_EMAILS_PER_DAY = 5;

const notFound = () => new ApiException('NOT_FOUND', 'Booking not found', HttpStatus.NOT_FOUND);

/** The ID number as stored: no spaces, dots or dashes, upper case, without a leading V/E/J/G/P. */
export function normalizeDocumentNumber(input: string): string {
  return input
    .replace(/[\s.-]/g, '')
    .toUpperCase()
    .replace(/^[VEJGP](?=\d)/, '');
}

/**
 * Sharing a paid booking (ADR-168): a public lookup by code and ID number, for a guest on another
 * browser or a companion who got the code by WhatsApp, and the e-mail with the link to it.
 */
/**
 * Failed lookups tolerated per window (ADR-206, ADR-232): of one code from one address (a person
 * mistyping), of one code from anywhere (someone guessing ID numbers from many addresses), and
 * from one address across codes (someone trying codes). The first one alone made a code lockable
 * by anybody; the last two stop guessing without that.
 */
const LOOKUP_MAX_MISSES = 10;
const LOOKUP_MAX_MISSES_ANYWHERE = 40;
const LOOKUP_MAX_MISSES_PER_IP = 30;
const LOOKUP_LOCK_MINUTES = 15;

/** `12••••78`: enough to recognize the document, not to copy it. */
const maskedDocument = (number: string) => {
  const clean = number.replace(/[^A-Za-z0-9]/g, '');
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 2)}${'•'.repeat(Math.min(4, clean.length - 4))}${clean.slice(-2)}`;
};

@Injectable()
export class BookingSharingService {
  constructor(
    private readonly database: DatabaseService,
    private readonly bookings: BookingsService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

  /** The booking without its payment, or 404 for any wrong code or number (never says which). */
  async lookup(input: LookupBookingRequest, meta?: RequestMeta): Promise<Booking> {
    const code = normalizeBookingCode(input.code);
    const document = normalizeDocumentNumber(input.documentNumber);
    // Anything that cannot be a code or an ID number is a miss without touching the database.
    if (!code || !/^[A-Z0-9]{5,14}$/.test(document)) throw notFound();
    // Guessing ID numbers against one code: after a few misses the code waits (ADR-206).
    const since = new Date(Date.now() - LOOKUP_LOCK_MINUTES * 60_000);
    const actions = ['booking.lookup_failed'];
    const [hereMisses, anywhereMisses, addressMisses] = await Promise.all([
      this.audit.countRecent({ actions, targetId: code, ip: meta?.ip, since }),
      this.audit.countRecent({ actions, targetId: code, since }),
      meta?.ip ? this.audit.countRecent({ actions, ip: meta.ip, since }) : Promise.resolve(0),
    ]);
    if (
      hereMisses >= LOOKUP_MAX_MISSES ||
      anywhereMisses >= LOOKUP_MAX_MISSES_ANYWHERE ||
      addressMisses >= LOOKUP_MAX_MISSES_PER_IP
    ) {
      throw new ApiException(
        'RATE_LIMITED',
        'Too many failed lookups for this code, try again in a few minutes',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const [row] = await this.database.db
      .select({ booking: bookings })
      .from(bookings)
      .innerJoin(bookingPassengers, eq(bookingPassengers.bookingId, bookings.id))
      .where(
        and(
          eq(bookings.code, code),
          eq(bookingPassengers.active, true),
          eq(bookingPassengers.kind, 'person'),
          sql`regexp_replace(${bookingPassengers.documentNumber}, '^[VEJGP](?=[0-9])', '') = ${document}`,
        ),
      )
      .limit(1);
    if (!row) {
      await this.audit.record({
        action: 'booking.lookup_failed',
        targetType: 'booking_code',
        targetId: code,
        ip: meta?.ip,
      });
      throw notFound();
    }
    const [booking] = await this.bookings.toBookings([row.booking]);
    if (booking!.status === 'confirmed' && booking!.trip.destinationArrivedAt) {
      throw notFound();
    }
    // What stays with whoever paid or booked: the payment, the invoice and its buyer, the contact
    // phone. Documents are masked: the passenger types theirs, the rest only see who travels.
    return {
      ...booking!,
      payment: null,
      invoice: null,
      billing: null,
      contactPhone: null,
      passengers: booking!.passengers.map((p) => ({
        ...p,
        documentNumber: maskedDocument(p.documentNumber),
      })),
    };
  }

  /** E-mails the link to the tickets of the caller's paid booking. */
  async emailTickets(
    userId: string,
    bookingId: string,
    input: EmailTicketsRequest,
    meta: RequestMeta,
  ): Promise<void> {
    const booking = await this.bookings.getMine(userId, bookingId);
    if (booking.status !== 'confirmed') {
      throw ApiException.conflict('Only a paid booking has tickets', 'BOOKING_NOT_CONFIRMED');
    }
    if (booking.trip.destinationArrivedAt) {
      throw ApiException.conflict(
        'The trip has arrived; ticket sharing is closed',
        'BOOKING_SHARING_CLOSED',
      );
    }
    if (!this.mailer.enabled) {
      throw ApiException.conflict('E-mail is not available', 'EMAIL_UNAVAILABLE');
    }
    const [counted] = await this.database.db
      .select({ sent: sql<number>`count(*)::int` })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.action, 'booking.tickets_emailed'),
          eq(auditEvents.targetId, booking.id),
          gt(auditEvents.createdAt, sql`now() - interval '1 day'`),
        ),
      );
    if ((counted?.sent ?? 0) >= TICKET_EMAILS_PER_DAY) {
      throw ApiException.conflict('Too many e-mails for this booking today', 'TICKET_EMAIL_LIMIT');
    }
    const locale = input.locale ?? 'es';
    const web = this.config.get('PUBLIC_WEB_URL').replace(/\/+$/, '');
    const link = `${web}/${localeSegment(locale)}/buscar-reserva?codigo=${encodeURIComponent(booking.code)}`;
    const when = `${longDate(booking.trip.departsAt, locale)}, ${localTime(booking.trip.departsAt)}`;
    const text = notificationMessages(locale).bookingTicketEmail(
      `${booking.from.name} → ${booking.to.name}`,
      when,
      booking.code,
      link,
    );
    await this.mailer.send({ to: input.email.trim(), subject: text.title, text: text.body });
    await this.audit.record({
      action: 'booking.tickets_emailed',
      actorUserId: userId,
      targetType: 'booking',
      targetId: booking.id,
      ip: meta.ip,
    });
  }
}
