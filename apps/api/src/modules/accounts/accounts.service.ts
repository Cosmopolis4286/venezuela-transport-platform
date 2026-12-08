import { HttpStatus, Injectable } from '@nestjs/common';
import { GUEST_BURST_HOURS, type AdminAccount, type GuestBurst } from '@vtp/shared-types';
import { and, count, desc, eq, gt, ilike, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { auditEvents } from '../audit/audit.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { guestBursts } from './guest-bursts.js';
import { normalizeEmail, normalizePhone } from '../identity/contact.js';
import { users, type User } from '../identity/identity.schema.js';
import {
  SessionsService,
  type Authenticated,
  type RequestMeta,
} from '../identity/sessions.service.js';
import { driverPresence, taxiRides } from '../taxi/taxi.schema.js';
import { TaxiService } from '../taxi/taxi.service.js';
import { whatsappChats } from '../whatsapp/whatsapp.schema.js';

const MIN_SEARCH = 3;
const MAX_RESULTS = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Blocking accounts (ADR-078). A blocked account is a `suspended` user: the sign-in, refresh and
 * every authenticated call already refuse it. Blocking also closes its sessions and phones,
 * takes a driver offline and withdraws the ride requests nobody has taken.
 */
@Injectable()
export class AccountsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly taxi: TaxiService,
  ) {}

  /**
   * By e-mail, phone (the account's, the one typed on a ride or the WhatsApp chat's), name or id.
   * A guest has no contact of its own, so the phone it typed on a ride finds it.
   */
  async search(query: string): Promise<AdminAccount[]> {
    const term = query.trim();
    if (term.length < MIN_SEARCH) return [];
    const db = this.database.db;
    const ids = new Set<string>();
    if (UUID.test(term)) ids.add(term.toLowerCase());
    const email = normalizeEmail(term);
    if (email) {
      const rows = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
      rows.forEach((r) => ids.add(r.id));
    }
    const phone = normalizePhone(term);
    if (phone) {
      const [own, rides, chats] = await Promise.all([
        db.select({ id: users.id }).from(users).where(eq(users.phone, phone)),
        db
          .selectDistinct({ id: taxiRides.passengerUserId })
          .from(taxiRides)
          .where(eq(taxiRides.contactPhone, phone)),
        db
          .select({ id: whatsappChats.userId })
          .from(whatsappChats)
          .where(eq(whatsappChats.phone, phone)),
      ]);
      own.forEach((r) => ids.add(r.id));
      rides.forEach((r) => ids.add(r.id));
      chats.forEach((r) => r.id && ids.add(r.id));
    }
    const escaped = term.replace(/[\\%_]/g, (c) => `\\${c}`);
    const byName = await db
      .select({ id: users.id })
      .from(users)
      .where(
        or(
          ilike(sql`concat_ws(' ', ${users.firstName}, ${users.lastName})`, `%${escaped}%`),
          ilike(sql`concat_ws(' ', ${users.lastName}, ${users.firstName})`, `%${escaped}%`),
        ),
      )
      .limit(MAX_RESULTS);
    byName.forEach((r) => ids.add(r.id));
    return this.accounts([...ids].slice(0, MAX_RESULTS));
  }

  /** Blocked accounts, latest first. */
  /** Guests created from one IP address in the last day, past the threshold (ADR-082). */
  async guestBursts(now = new Date()): Promise<GuestBurst[]> {
    const rows = await this.database.db
      .select({ ip: auditEvents.ip, userId: auditEvents.actorUserId, at: auditEvents.createdAt })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.action, 'auth.guest'),
          isNotNull(auditEvents.ip),
          isNotNull(auditEvents.actorUserId),
          gt(auditEvents.createdAt, new Date(now.getTime() - GUEST_BURST_HOURS * 3_600_000)),
        ),
      )
      .limit(10_000);
    return guestBursts(rows.map((r) => ({ ip: r.ip!, userId: r.userId!, at: r.at })));
  }

  async blocked(): Promise<AdminAccount[]> {
    const rows = await this.database.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.status, 'suspended'))
      .orderBy(desc(users.blockedAt))
      .limit(100);
    return this.accounts(rows.map((r) => r.id));
  }

  async block(
    staff: Authenticated,
    userId: string,
    reason: string,
    meta: RequestMeta,
  ): Promise<AdminAccount> {
    const user = await this.requireBlockable(staff, userId);
    if (user.status !== 'suspended') {
      await this.database.db
        .update(users)
        .set({ status: 'suspended', blockedAt: new Date(), blockedReason: reason })
        .where(and(eq(users.id, userId), eq(users.status, 'active')));
      // Closes every session and phone, takes a driver offline and withdraws open requests.
      await this.sessions.revokeAll(userId, 'account_blocked');
      await this.database.db.delete(driverPresence).where(eq(driverPresence.userId, userId));
      const withdrawn = await this.taxi.cancelRequestsOf(userId, staff, meta);
      await this.audit.record({
        action: 'account.blocked',
        actorUserId: staff.user.id,
        targetType: 'user',
        targetId: userId,
        ip: meta.ip,
        metadata: { reason, withdrawnRequests: withdrawn },
      });
    }
    return (await this.accounts([userId]))[0]!;
  }

  async unblock(staff: Authenticated, userId: string, meta: RequestMeta): Promise<AdminAccount> {
    const user = await this.requireBlockable(staff, userId);
    if (user.status === 'suspended') {
      await this.database.db
        .update(users)
        .set({ status: 'active', blockedAt: null, blockedReason: null })
        .where(and(eq(users.id, userId), eq(users.status, 'suspended')));
      await this.audit.record({
        action: 'account.unblocked',
        actorUserId: staff.user.id,
        targetType: 'user',
        targetId: userId,
        ip: meta.ip,
        metadata: { previousReason: user.blockedReason },
      });
    }
    return (await this.accounts([userId]))[0]!;
  }

  /** Not staff, not yourself, not a deleted account. */
  private async requireBlockable(staff: Authenticated, userId: string): Promise<User> {
    const [user] = await this.database.db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new ApiException('NOT_FOUND', 'Account not found', HttpStatus.NOT_FOUND);
    if (user.id === staff.user.id || user.platformRole !== null || user.status === 'deleted') {
      throw ApiException.conflict('This account cannot be blocked', 'ACCOUNT_NOT_BLOCKABLE');
    }
    return user;
  }

  private async accounts(ids: string[]): Promise<AdminAccount[]> {
    if (!ids.length) return [];
    const db = this.database.db;
    const [rows, rides] = await Promise.all([
      db.select().from(users).where(inArray(users.id, ids)),
      db
        .select({
          userId: taxiRides.passengerUserId,
          total: count(),
          unanswered: sql<number>`count(*) filter (where ${taxiRides.status} = 'expired')`.mapWith(
            Number,
          ),
        })
        .from(taxiRides)
        .where(inArray(taxiRides.passengerUserId, ids))
        .groupBy(taxiRides.passengerUserId),
    ]);
    const stats = new Map(rides.map((r) => [r.userId, r]));
    return rows.map((u) => ({
      userId: u.id,
      name: [u.firstName, u.lastName].filter(Boolean).join(' ') || null,
      phone: u.phone,
      email: u.email,
      guest: u.guest,
      staff: u.platformRole !== null,
      status: u.status,
      createdAt: u.createdAt.toISOString(),
      blockedAt: u.blockedAt?.toISOString() ?? null,
      blockedReason: u.blockedReason,
      rides: {
        total: stats.get(u.id)?.total ?? 0,
        unanswered: stats.get(u.id)?.unanswered ?? 0,
      },
    }));
  }
}
