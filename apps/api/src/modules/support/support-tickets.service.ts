import { HttpStatus, Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  PLATFORM_ROLES,
  platformRoleHasPermission,
  SUPPORT_MAX_OPEN_TICKETS,
  SUPPORT_MAX_UNANSWERED_MESSAGES,
  SUPPORT_METRICS_DAYS,
  type AdminSupportMetrics,
  type AdminSupportTicketDetail,
  type AdminSupportCounts,
  type AdminSupportTicketSummary,
  type CreateSupportTicketRequest,
  type RateSupportTicketRequest,
  type SupportCategory,
  type SupportMessage,
  type SupportTicketDetail,
  type SupportTicketStatus,
  type SupportTicketSummary,
} from '@vtp/shared-types';
import { and, asc, count, desc, eq, gte, inArray, isNotNull, min, ne } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { bookings } from '../bookings/bookings.schema.js';
import { users } from '../identity/identity.schema.js';
import { assertNotGuest } from '../identity/guest.service.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  supportMessages,
  supportTickets,
  type SupportMessageRow,
  type SupportTicketRow,
} from './support-tickets.schema.js';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `SOP-${code}`;
};

/** The platform roles that attend support requests. */
const supportRoles = () =>
  PLATFORM_ROLES.filter((role) => platformRoleHasPermission(role, 'support.manage'));

const notFound = () => new ApiException('NOT_FOUND', 'Request not found', HttpStatus.NOT_FOUND);

const fullName = (user: { firstName: string | null; lastName: string | null } | undefined) =>
  [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Sin nombre';

const message = (row: SupportMessageRow): SupportMessage => ({
  id: row.id,
  fromStaff: row.fromStaff,
  body: row.body,
  createdAt: row.createdAt.toISOString(),
});

/**
 * Support requests (ADR-237). The person opens one from the help center, support answers it from
 * the admin panel, and each answer reaches them as a notice. The thread never shows which staff
 * member wrote.
 */
@Injectable()
export class SupportTicketsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private summary(row: SupportTicketRow, lastStaffAt: Date | null): SupportTicketSummary {
    return {
      id: row.id,
      code: row.code,
      category: row.category as SupportCategory,
      subject: row.subject,
      status: row.status as SupportTicketStatus,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      unread: lastStaffAt !== null && lastStaffAt > row.userSeenAt,
    };
  }

  private async lastStaffAt(ticketIds: string[]): Promise<Map<string, Date>> {
    if (ticketIds.length === 0) return new Map();
    const rows = await this.database.db
      .select({ ticketId: supportMessages.ticketId, at: supportMessages.createdAt })
      .from(supportMessages)
      .where(and(inArray(supportMessages.ticketId, ticketIds), eq(supportMessages.fromStaff, true)))
      .orderBy(asc(supportMessages.createdAt));
    const latest = new Map<string, Date>();
    for (const row of rows) latest.set(row.ticketId, row.at);
    return latest;
  }

  private async ownTicket(auth: Authenticated, id: string): Promise<SupportTicketRow> {
    const [row] = await this.database.db
      .select()
      .from(supportTickets)
      .where(and(eq(supportTickets.id, id), eq(supportTickets.userId, auth.user.id)));
    if (!row) throw notFound();
    return row;
  }

  // ── The person ──────────────────────────────────────────────────────────

  async create(
    auth: Authenticated,
    input: CreateSupportTicketRequest,
    meta: RequestMeta,
  ): Promise<SupportTicketDetail> {
    assertNotGuest(auth);
    const userId = auth.user.id;
    const subject = input.subject.trim();
    const body = input.body.trim();
    if (subject.length < 3 || body.length < 5) {
      throw new ApiException('VALIDATION_FAILED', 'Write a subject and a message', 400);
    }
    const [open] = await this.database.db
      .select({ total: count() })
      .from(supportTickets)
      .where(and(eq(supportTickets.userId, userId), ne(supportTickets.status, 'closed')));
    if ((open?.total ?? 0) >= SUPPORT_MAX_OPEN_TICKETS) {
      throw new ApiException(
        'RATE_LIMITED',
        'Too many open requests',
        HttpStatus.TOO_MANY_REQUESTS,
        'SUPPORT_TOO_MANY_OPEN',
      );
    }
    let bookingId: string | null = null;
    const bookingCode = input.bookingCode?.trim().toUpperCase();
    if (bookingCode) {
      const [booking] = await this.database.db
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(eq(bookings.code, bookingCode), eq(bookings.userId, userId)));
      if (!booking) {
        throw ApiException.conflict('That booking is not yours', 'SUPPORT_NOT_YOUR_BOOKING');
      }
      bookingId = booking.id;
    }
    const organizationId =
      input.category === 'organization'
        ? await this.organizationOf(userId, input.organizationId)
        : null;
    const ticket = await this.database.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(supportTickets)
        .values({
          code: newCode(),
          userId,
          // Operators' requests reach them in the transport app, everyone else's in the passenger one.
          app: input.category === 'organization' ? 'transport' : 'passenger',
          category: input.category,
          subject,
          bookingId,
          organizationId,
        })
        .returning();
      await tx
        .insert(supportMessages)
        .values({ ticketId: created!.id, authorUserId: userId, fromStaff: false, body });
      return created!;
    });
    await this.audit.record({
      action: 'support.ticket_created',
      actorUserId: userId,
      targetType: 'support_ticket',
      targetId: ticket.id,
      ip: meta.ip,
      metadata: { category: input.category },
    });
    this.notifyStaff(ticket, userId, false);
    return this.getMine(auth, ticket.id);
  }

  /**
   * The company a request is about: the one the person chose among their own, or the only one
   * they belong to. Several and none chosen, or none at all: unknown (support asks).
   */
  private async organizationOf(userId: string, chosen?: string): Promise<string | null> {
    const own = await this.database.db
      .select({ id: memberships.organizationId })
      .from(memberships)
      .where(eq(memberships.userId, userId));
    if (chosen) {
      if (!own.some((entry) => entry.id === chosen)) {
        throw ApiException.conflict('That company is not yours', 'SUPPORT_NOT_YOUR_ORGANIZATION');
      }
      return chosen;
    }
    return own.length === 1 ? own[0]!.id : null;
  }

  private async organizationNames(ids: (string | null)[]): Promise<Map<string, string>> {
    const known = [...new Set(ids.filter((id): id is string => id !== null))];
    if (known.length === 0) return new Map();
    const rows = await this.database.db
      .select({
        id: organizations.id,
        legalName: organizations.legalName,
        tradeName: organizations.tradeName,
      })
      .from(organizations)
      .where(inArray(organizations.id, known));
    return new Map(rows.map((row) => [row.id, row.tradeName ?? row.legalName]));
  }

  private organizationRef(id: string | null, names: Map<string, string>) {
    return id && names.has(id) ? { id, name: names.get(id)! } : null;
  }

  async listMine(auth: Authenticated): Promise<SupportTicketSummary[]> {
    const rows = await this.database.db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, auth.user.id))
      .orderBy(desc(supportTickets.updatedAt))
      .limit(100);
    const staff = await this.lastStaffAt(rows.map((row) => row.id));
    return rows.map((row) => this.summary(row, staff.get(row.id) ?? null));
  }

  /** Opening the thread marks the answers as read. */
  async getMine(auth: Authenticated, id: string): Promise<SupportTicketDetail> {
    const row = await this.ownTicket(auth, id);
    const messages = await this.database.db
      .select()
      .from(supportMessages)
      .where(eq(supportMessages.ticketId, id))
      .orderBy(asc(supportMessages.createdAt));
    const lastStaff = [...messages].reverse().find((entry) => entry.fromStaff)?.createdAt ?? null;
    const detail: SupportTicketDetail = {
      ...this.summary(row, lastStaff),
      bookingCode: await this.bookingCode(row.bookingId),
      messages: messages.map(message),
      rating:
        row.ratingStars === null ? null : { stars: row.ratingStars, comment: row.ratingComment },
    };
    if (detail.unread) {
      await this.database.db
        .update(supportTickets)
        .set({ userSeenAt: new Date() })
        .where(eq(supportTickets.id, id));
    }
    return detail;
  }

  private async bookingCode(bookingId: string | null): Promise<string | null> {
    if (!bookingId) return null;
    const [booking] = await this.database.db
      .select({ code: bookings.code })
      .from(bookings)
      .where(eq(bookings.id, bookingId));
    return booking?.code ?? null;
  }

  /** Writing again to a closed request reopens it. */
  async reply(auth: Authenticated, id: string, bodyInput: string): Promise<SupportTicketDetail> {
    const row = await this.ownTicket(auth, id);
    const body = bodyInput.trim();
    if (!body) throw new ApiException('VALIDATION_FAILED', 'Write a message', 400);
    if (row.status === 'closed') {
      // Reopening counts like opening: the cap of open requests holds.
      const [open] = await this.database.db
        .select({ total: count() })
        .from(supportTickets)
        .where(and(eq(supportTickets.userId, auth.user.id), ne(supportTickets.status, 'closed')));
      if ((open?.total ?? 0) >= SUPPORT_MAX_OPEN_TICKETS) {
        throw new ApiException(
          'RATE_LIMITED',
          'Too many open requests',
          HttpStatus.TOO_MANY_REQUESTS,
          'SUPPORT_TOO_MANY_OPEN',
        );
      }
    }
    if (row.status === 'open') {
      // Several messages in a row with no answer is a person waiting, or someone flooding.
      const thread = await this.database.db
        .select({ fromStaff: supportMessages.fromStaff })
        .from(supportMessages)
        .where(eq(supportMessages.ticketId, id))
        .orderBy(desc(supportMessages.createdAt))
        .limit(SUPPORT_MAX_UNANSWERED_MESSAGES);
      if (
        thread.length >= SUPPORT_MAX_UNANSWERED_MESSAGES &&
        thread.every((entry) => !entry.fromStaff)
      ) {
        throw new ApiException(
          'RATE_LIMITED',
          'Wait for support to answer',
          HttpStatus.TOO_MANY_REQUESTS,
          'SUPPORT_AWAITING_REPLY',
        );
      }
    }
    await this.database.db.transaction(async (tx) => {
      await tx
        .insert(supportMessages)
        .values({ ticketId: id, authorUserId: auth.user.id, fromStaff: false, body });
      await tx
        .update(supportTickets)
        .set({ status: 'open', closedAt: null, updatedAt: new Date(), userSeenAt: new Date() })
        .where(eq(supportTickets.id, id));
    });
    // Support is told only when nobody was on it: while it waits, more messages add no noise.
    if (row.status !== 'open') this.notifyStaff(row, auth.user.id, true);
    return this.getMine(auth, id);
  }

  /** Push and e-mail to the support team (after the message is saved, never in its transaction). */
  private notifyStaff(
    ticket: Pick<SupportTicketRow, 'code' | 'subject'>,
    authorId: string,
    again: boolean,
  ): void {
    this.notifications.later(async () => ({
      kind: 'support_request_received',
      userIds: (
        await this.database.db
          .select({ id: users.id })
          .from(users)
          .where(inArray(users.platformRole, supportRoles()))
      )
        .map((staff) => staff.id)
        .filter((id) => id !== authorId),
      app: 'transport',
      email: true,
      reference: { key: 'screen', id: 'admin-support' },
      text: (messages) => messages.supportRequestReceived(ticket.code, ticket.subject, again),
    }));
  }

  async closeMine(auth: Authenticated, id: string): Promise<SupportTicketDetail> {
    const row = await this.ownTicket(auth, id);
    if (row.status !== 'closed') {
      await this.database.db
        .update(supportTickets)
        .set({ status: 'closed', closedAt: new Date(), updatedAt: new Date() })
        .where(eq(supportTickets.id, id));
    }
    return this.getMine(auth, id);
  }

  async rate(
    auth: Authenticated,
    id: string,
    input: RateSupportTicketRequest,
  ): Promise<SupportTicketDetail> {
    const row = await this.ownTicket(auth, id);
    if (row.status !== 'closed') {
      throw ApiException.conflict('Close the request before rating it', 'RELOAD_AND_RETRY');
    }
    await this.database.db
      .update(supportTickets)
      .set({ ratingStars: input.stars, ratingComment: input.comment?.trim() || null })
      .where(eq(supportTickets.id, id));
    return this.getMine(auth, id);
  }

  // ── Support staff ───────────────────────────────────────────────────────

  /** Tickets per state, counted in the database (the inbox tabs). */
  async adminCounts(): Promise<AdminSupportCounts> {
    const rows = await this.database.db
      .select({ status: supportTickets.status, total: count() })
      .from(supportTickets)
      .groupBy(supportTickets.status);
    const result: AdminSupportCounts = { open: 0, answered: 0, closed: 0 };
    for (const row of rows) {
      if (row.status in result) result[row.status as SupportTicketStatus] = row.total;
    }
    return result;
  }

  /** How fast and how well support answers: the last `SUPPORT_METRICS_DAYS` days (ADR-347). */
  async adminMetrics(now = new Date()): Promise<AdminSupportMetrics> {
    const since = new Date(now.getTime() - SUPPORT_METRICS_DAYS * 24 * 3_600_000);
    const opened = await this.database.db
      .select({
        id: supportTickets.id,
        category: supportTickets.category,
        at: supportTickets.createdAt,
      })
      .from(supportTickets)
      .where(gte(supportTickets.createdAt, since));
    const firstAnswers = await this.database.db
      .select({ id: supportTickets.id, at: min(supportMessages.createdAt) })
      .from(supportTickets)
      .innerJoin(
        supportMessages,
        and(eq(supportMessages.ticketId, supportTickets.id), eq(supportMessages.fromStaff, true)),
      )
      .where(gte(supportTickets.createdAt, since))
      .groupBy(supportTickets.id);
    const answeredAt = new Map(firstAnswers.map((row) => [row.id, row.at]));
    const minutes = opened
      .flatMap((ticket) => {
        const answered = answeredAt.get(ticket.id);
        return answered ? [Math.max(0, (answered.getTime() - ticket.at.getTime()) / 60_000)] : [];
      })
      .sort((a, b) => a - b);
    const middle = Math.floor(minutes.length / 2);
    const median =
      minutes.length === 0
        ? 0
        : minutes.length % 2
          ? minutes[middle]!
          : (minutes[middle - 1]! + minutes[middle]!) / 2;
    const ratings = await this.database.db
      .select({ stars: supportTickets.ratingStars })
      .from(supportTickets)
      .where(and(isNotNull(supportTickets.ratingStars), gte(supportTickets.closedAt, since)));
    const waiting = await this.database.db
      .select({ at: supportTickets.updatedAt })
      .from(supportTickets)
      .where(eq(supportTickets.status, 'open'))
      .orderBy(asc(supportTickets.updatedAt));
    const waited = (hours: number) =>
      waiting.filter((row) => now.getTime() - row.at.getTime() > hours * 3_600_000).length;
    const perTopic = new Map<string, number>();
    for (const ticket of opened) {
      perTopic.set(ticket.category, (perTopic.get(ticket.category) ?? 0) + 1);
    }
    return {
      days: SUPPORT_METRICS_DAYS,
      opened: opened.length,
      answered: minutes.length,
      firstResponse:
        minutes.length === 0
          ? null
          : {
              medianMinutes: Math.round(median),
              within24hPercent: Math.round(
                (minutes.filter((value) => value <= 24 * 60).length / minutes.length) * 100,
              ),
            },
      rating:
        ratings.length === 0
          ? null
          : {
              average:
                Math.round(
                  (ratings.reduce((sum, row) => sum + row.stars!, 0) / ratings.length) * 10,
                ) / 10,
              count: ratings.length,
            },
      waiting: {
        total: waiting.length,
        over24h: waited(24),
        over72h: waited(72),
        oldestAt: waiting[0]?.at.toISOString() ?? null,
      },
      byCategory: [...perTopic.entries()]
        .map(([category, total]) => ({ category: category as SupportCategory, opened: total }))
        .sort((a, b) => b.opened - a.opened),
    };
  }

  async adminList(status?: SupportTicketStatus): Promise<AdminSupportTicketSummary[]> {
    const rows = await this.database.db
      .select({
        ticket: supportTickets,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(supportTickets)
      .innerJoin(users, eq(users.id, supportTickets.userId))
      .where(status ? eq(supportTickets.status, status) : undefined)
      // Waiting for support first, the oldest at the top (they have waited longest); the closed
      // ones the other way round: the cap of 200 must keep the latest, not the oldest.
      .orderBy(status === 'closed' ? desc(supportTickets.updatedAt) : asc(supportTickets.updatedAt))
      .limit(200);
    const counts = rows.length
      ? await this.database.db
          .select({ ticketId: supportMessages.ticketId, total: count() })
          .from(supportMessages)
          .where(
            inArray(
              supportMessages.ticketId,
              rows.map((row) => row.ticket.id),
            ),
          )
          .groupBy(supportMessages.ticketId)
      : [];
    const totals = new Map(counts.map((entry) => [entry.ticketId, entry.total]));
    const companies = await this.organizationNames(rows.map((row) => row.ticket.organizationId));
    return rows.map((row) => ({
      ...this.summary(row.ticket, null),
      unread: false,
      requester: { id: row.ticket.userId, name: fullName(row) },
      organization: this.organizationRef(row.ticket.organizationId, companies),
      messageCount: totals.get(row.ticket.id) ?? 0,
    }));
  }

  async adminGet(id: string): Promise<AdminSupportTicketDetail> {
    const [row] = await this.database.db
      .select({ ticket: supportTickets, user: users })
      .from(supportTickets)
      .innerJoin(users, eq(users.id, supportTickets.userId))
      .where(eq(supportTickets.id, id));
    if (!row) throw notFound();
    const messages = await this.database.db
      .select()
      .from(supportMessages)
      .where(eq(supportMessages.ticketId, id))
      .orderBy(asc(supportMessages.createdAt));
    const { unread: _unread, ...base } = this.summary(row.ticket, null);
    void _unread;
    return {
      ...base,
      bookingCode: await this.bookingCode(row.ticket.bookingId),
      bookingId: row.ticket.bookingId,
      organization: this.organizationRef(
        row.ticket.organizationId,
        await this.organizationNames([row.ticket.organizationId]),
      ),
      app: row.ticket.app === 'transport' ? 'transport' : 'passenger',
      messages: messages.map(message),
      rating:
        row.ticket.ratingStars === null
          ? null
          : { stars: row.ticket.ratingStars, comment: row.ticket.ratingComment },
      requester: {
        id: row.user.id,
        name: fullName(row.user),
        email: row.user.email,
        phone: row.user.phone,
      },
    };
  }

  async adminReply(
    auth: Authenticated,
    id: string,
    bodyInput: string,
    meta: RequestMeta,
  ): Promise<AdminSupportTicketDetail> {
    const [row] = await this.database.db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, id));
    if (!row) throw notFound();
    const body = bodyInput.trim();
    if (!body) throw new ApiException('VALIDATION_FAILED', 'Write an answer', 400);
    await this.database.db.transaction(async (tx) => {
      await tx
        .insert(supportMessages)
        .values({ ticketId: id, authorUserId: auth.user.id, fromStaff: true, body });
      await tx
        .update(supportTickets)
        .set({ status: 'answered', closedAt: null, updatedAt: new Date() })
        .where(eq(supportTickets.id, id));
    });
    await this.audit.record({
      action: 'support.ticket_answered',
      actorUserId: auth.user.id,
      targetType: 'support_ticket',
      targetId: id,
      ip: meta.ip,
    });
    // After the answer is saved, never inside its transaction (ADR-026).
    this.notifications.send({
      kind: 'support_replied',
      userIds: [row.userId],
      app: row.app === 'transport' ? 'transport' : 'passenger',
      email: true,
      text: (m) => m.supportReplied(row.code, row.subject),
      reference: { key: 'supportTicketId', id },
    });
    return this.adminGet(id);
  }

  async adminClose(
    auth: Authenticated,
    id: string,
    meta: RequestMeta,
  ): Promise<AdminSupportTicketDetail> {
    const [row] = await this.database.db
      .select({ id: supportTickets.id })
      .from(supportTickets)
      .where(eq(supportTickets.id, id));
    if (!row) throw notFound();
    await this.database.db
      .update(supportTickets)
      .set({ status: 'closed', closedAt: new Date(), updatedAt: new Date() })
      .where(eq(supportTickets.id, id));
    await this.audit.record({
      action: 'support.ticket_closed',
      actorUserId: auth.user.id,
      targetType: 'support_ticket',
      targetId: id,
      ip: meta.ip,
    });
    return this.adminGet(id);
  }
}
