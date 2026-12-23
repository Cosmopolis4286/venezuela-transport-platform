import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ABUSE_HOLD_WINDOW_HOURS,
  ACCOUNT_LIST_PAGE_SIZE,
  GUEST_BURST_HOURS,
  PLATFORM_ROLES,
  type AccountOrganizationOption,
  type AdminAccount,
  type AdminAccountListItem,
  type AdminAccountDetail,
  type AccountAbuseSignal,
  type AdminAccountPage,
  type CreateAccountRequest,
  type GuestBurst,
  type OrganizationRole,
  type PlatformRole,
  type UpdateAccountRequest,
} from '@vtp/shared-types';
import { and, count, desc, eq, gt, ilike, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { auditEvents } from '../audit/audit.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { AccountDeletionService } from '../identity/account-deletion.service.js';
import { hashPassword } from '../identity/crypto/password-hasher.js';
import { abuseSignals } from './abuse-signals.js';
import { guestBursts } from './guest-bursts.js';
import { normalizeEmail, normalizePhone } from '../identity/contact.js';
import { users, type User } from '../identity/identity.schema.js';
import { isUniqueViolation } from '../identity/users.service.js';
import {
  SessionsService,
  type Authenticated,
  type RequestMeta,
} from '../identity/sessions.service.js';
import { bookings } from '../bookings/bookings.schema.js';
import { payments } from '../payments/payments.schema.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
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
    private readonly deletion: AccountDeletionService,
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

  /**
   * Accounts that hold seats and let them expire, reserve in cash and do not board, or have
   * payments rejected (ADR-227): a list to look at, not a block.
   */
  async abuse(now = new Date()): Promise<AccountAbuseSignal[]> {
    const ago = (ms: number) => new Date(now.getTime() - ms);
    const [holds, noShows, rejected] = await Promise.all([
      this.database.db
        .select({
          userId: bookings.userId,
          n: count(),
          last: sql<Date>`max(${bookings.createdAt})`,
        })
        .from(bookings)
        .where(
          and(
            eq(bookings.status, 'expired'),
            sql`${bookings.confirmedAt} is null`,
            gt(bookings.createdAt, ago(ABUSE_HOLD_WINDOW_HOURS * 3_600_000)),
          ),
        )
        .groupBy(bookings.userId)
        .having(sql`count(*) >= 4`),
      this.database.db
        .select({
          userId: bookings.userId,
          n: count(),
          last: sql<Date>`max(${bookings.arrivesAt})`,
        })
        .from(bookings)
        .where(
          and(
            eq(bookings.status, 'confirmed'),
            eq(bookings.payOnBoarding, true),
            sql`${bookings.cashCollectedAt} is null`,
            sql`${bookings.arrivesAt} < ${now}`,
            gt(bookings.arrivesAt, ago(90 * 86_400_000)),
          ),
        )
        .groupBy(bookings.userId)
        .having(sql`count(*) >= 2`),
      this.database.db
        .select({
          userId: payments.userId,
          n: count(),
          last: sql<Date>`max(${payments.reportedAt})`,
        })
        .from(payments)
        .where(and(eq(payments.status, 'rejected'), gt(payments.reportedAt, ago(7 * 86_400_000))))
        .groupBy(payments.userId)
        .having(sql`count(*) >= 3`),
    ]);
    const ids = [...new Set([...holds, ...noShows, ...rejected].map((r) => r.userId))];
    if (ids.length === 0) return [];
    const people = await this.database.db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        guest: users.guest,
        status: users.status,
      })
      .from(users)
      .where(inArray(users.id, ids));
    const byId = new Map(people.map((u) => [u.id, u]));
    const rows = (
      [
        ['hold_churn', holds],
        ['cash_no_show', noShows],
        ['rejected_payments', rejected],
      ] as const
    ).flatMap(([kind, list]) =>
      list.flatMap((r) => {
        const person = byId.get(r.userId);
        if (!person) return [];
        return [
          {
            userId: r.userId,
            name: [person.firstName, person.lastName].filter(Boolean).join(' ') || null,
            guest: person.guest,
            blocked: person.status === 'suspended',
            kind,
            count: r.n,
            lastAt: new Date(r.last),
          },
        ];
      }),
    );
    return abuseSignals(rows);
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

  /** The newest real accounts (no guests, no deleted ones), so staff can browse without a search. */
  async recent(): Promise<AdminAccount[]> {
    const rows = await this.database.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.guest, false), eq(users.codeOnly, false), ne(users.status, 'deleted')))
      .orderBy(desc(users.createdAt))
      .limit(30);
    return this.inOrder(rows.map((r) => r.id));
  }

  /** Everyone with a platform role. */
  async staff(): Promise<AdminAccount[]> {
    const rows = await this.database.db
      .select({ id: users.id })
      .from(users)
      .where(isNotNull(users.platformRole))
      .orderBy(users.platformRole, users.createdAt);
    return this.inOrder(rows.map((r) => r.id));
  }

  /** One account with its organizations and bookings (ADR-147). */
  async detail(userId: string): Promise<AdminAccountDetail> {
    const [account] = await this.accounts([userId]);
    if (!account) throw new ApiException('NOT_FOUND', 'Account not found', HttpStatus.NOT_FOUND);
    const [user] = await this.database.db.select().from(users).where(eq(users.id, userId));
    const [member, [booked]] = await Promise.all([
      this.database.db
        .select({
          id: organizations.id,
          name: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
          role: memberships.role,
        })
        .from(memberships)
        .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
        .where(eq(memberships.userId, userId)),
      this.database.db.select({ n: count() }).from(bookings).where(eq(bookings.userId, userId)),
    ]);
    return {
      ...account,
      codeOnly: user!.codeOnly,
      identityVerified: user!.identityVerifiedAt !== null,
      memberships: member.map((m) => ({ organization: { id: m.id, name: m.name }, role: m.role })),
      bookings: booked?.n ?? 0,
    };
  }

  /**
   * Gives, changes or takes away a platform role (ADR-147). Never on yourself (nobody locks
   * themselves out or promotes themselves), nor on a guest, a blocked or a deleted account. The
   * caller is an admin (`staff.manage`) and is not the target, so an admin always remains.
   */
  async setPlatformRole(
    staff: Authenticated,
    userId: string,
    role: PlatformRole | null,
    meta: RequestMeta,
  ): Promise<AdminAccountDetail> {
    if (role !== null && !PLATFORM_ROLES.includes(role)) {
      throw new ApiException('VALIDATION_FAILED', 'Unknown role', HttpStatus.BAD_REQUEST);
    }
    const [user] = await this.database.db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new ApiException('NOT_FOUND', 'Account not found', HttpStatus.NOT_FOUND);
    if (user.id === staff.user.id || user.guest || user.codeOnly || user.status !== 'active') {
      throw ApiException.conflict(
        'This platform role cannot be changed',
        'PLATFORM_ROLE_NOT_ASSIGNABLE',
      );
    }
    if (user.platformRole !== role) {
      await this.database.db.update(users).set({ platformRole: role }).where(eq(users.id, userId));
      await this.audit.record({
        action: 'user.platform_role_changed',
        actorUserId: staff.user.id,
        targetType: 'user',
        targetId: userId,
        ip: meta.ip,
        metadata: { from: user.platformRole, to: role },
      });
    }
    return this.detail(userId);
  }

  /** Real accounts (no guests, no company-code ones), filtered and paged (ADR-152). */
  async list(filter: {
    q: string;
    role: PlatformRole | 'any' | 'none' | '';
    status: 'active' | 'suspended' | 'deleted' | '';
    page: number;
    /** Has this role in some organization (`any`: in any), optionally in `organizationId`. */
    orgRole?: OrganizationRole | 'any' | '';
    organizationId?: string;
  }): Promise<AdminAccountPage> {
    const term = filter.q.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
    const where = and(
      eq(users.guest, false),
      eq(users.codeOnly, false),
      filter.status ? eq(users.status, filter.status) : undefined,
      filter.role === 'any'
        ? isNotNull(users.platformRole)
        : filter.role === 'none'
          ? sql`${users.platformRole} is null`
          : filter.role
            ? eq(users.platformRole, filter.role)
            : undefined,
      filter.orgRole || filter.organizationId
        ? inArray(
            users.id,
            this.database.db
              .select({ id: memberships.userId })
              .from(memberships)
              .where(
                and(
                  filter.orgRole && filter.orgRole !== 'any'
                    ? eq(memberships.role, filter.orgRole)
                    : undefined,
                  filter.organizationId
                    ? eq(memberships.organizationId, filter.organizationId)
                    : undefined,
                ),
              ),
          )
        : undefined,
      term
        ? or(
            ilike(users.email, `%${term}%`),
            ilike(users.phone, `%${term}%`),
            ilike(sql`concat_ws(' ', ${users.firstName}, ${users.lastName})`, `%${term}%`),
          )
        : undefined,
    );
    const page = Math.max(1, Math.floor(filter.page) || 1);
    const [rows, [total]] = await Promise.all([
      this.database.db
        .select({ id: users.id })
        .from(users)
        .where(where)
        .orderBy(desc(users.createdAt), users.id)
        .limit(ACCOUNT_LIST_PAGE_SIZE)
        .offset((page - 1) * ACCOUNT_LIST_PAGE_SIZE),
      this.database.db.select({ n: count() }).from(users).where(where),
    ]);
    const ids = rows.map((r) => r.id);
    const [accounts, member] = await Promise.all([
      this.inOrder(ids),
      ids.length
        ? this.database.db
            .select({
              userId: memberships.userId,
              id: organizations.id,
              name: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
              role: memberships.role,
            })
            .from(memberships)
            .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
            .where(inArray(memberships.userId, ids))
            .orderBy(organizations.legalName)
        : Promise.resolve([]),
    ]);
    const items: AdminAccountListItem[] = accounts.map((account) => ({
      ...account,
      memberships: member
        .filter((m) => m.userId === account.userId)
        .map((m) => ({ organization: { id: m.id, name: m.name }, role: m.role })),
    }));
    return {
      items,
      total: total?.n ?? 0,
      page,
      pageSize: ACCOUNT_LIST_PAGE_SIZE,
    };
  }

  /** Organizations to filter the account list by (active ones, by name). */
  async organizationOptions(): Promise<AccountOrganizationOption[]> {
    return this.database.db
      .select({
        id: organizations.id,
        name: sql<string>`coalesce(${organizations.tradeName}, ${organizations.legalName})`,
        type: organizations.type,
      })
      .from(organizations)
      .where(eq(organizations.status, 'active'))
      .orderBy(sql`coalesce(${organizations.tradeName}, ${organizations.legalName})`)
      .limit(500);
  }

  /** Creates an account. Contacts start unverified: the person confirms them on first sign-in. */
  async create(
    staff: Authenticated,
    input: CreateAccountRequest,
    meta: RequestMeta,
  ): Promise<AdminAccountDetail> {
    const email = this.contact('email', input.email);
    const phone = this.contact('phone', input.phone);
    if (!email && !phone) {
      throw ApiException.conflict(
        'An account needs an e-mail or a phone',
        'ACCOUNT_CONTACT_REQUIRED',
      );
    }
    await this.requireContactsFree(email, phone, null);
    let created: User | undefined;
    try {
      [created] = await this.database.db
        .insert(users)
        .values({
          email,
          phone,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          passwordHash: input.password ? await hashPassword(input.password) : null,
        })
        .returning();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw ApiException.conflict('That e-mail or phone is already in use', 'CONTACT_TAKEN');
      }
      throw error;
    }
    await this.audit.record({
      action: 'user.created_by_staff',
      actorUserId: staff.user.id,
      targetType: 'user',
      targetId: created!.id,
      ip: meta.ip,
      metadata: { withPassword: Boolean(input.password) },
    });
    return this.detail(created!.id);
  }

  /** Edits name and contacts; a changed contact stops being verified. Never staff or yourself. */
  async update(
    staff: Authenticated,
    userId: string,
    input: UpdateAccountRequest,
    meta: RequestMeta,
  ): Promise<AdminAccountDetail> {
    const user = await this.requireEditable(staff, userId);
    const changes: Partial<typeof users.$inferInsert> = {};
    if (input.firstName !== undefined) changes.firstName = input.firstName.trim();
    if (input.lastName !== undefined) changes.lastName = input.lastName.trim();
    const email = input.email === undefined ? user.email : this.contact('email', input.email);
    const phone = input.phone === undefined ? user.phone : this.contact('phone', input.phone);
    if (!email && !phone) {
      throw ApiException.conflict(
        'An account needs an e-mail or a phone',
        'ACCOUNT_CONTACT_REQUIRED',
      );
    }
    if (email !== user.email) {
      changes.email = email;
      changes.emailVerifiedAt = null;
    }
    if (phone !== user.phone) {
      changes.phone = phone;
      changes.phoneVerifiedAt = null;
    }
    await this.requireContactsFree(
      changes.email !== undefined ? email : null,
      changes.phone !== undefined ? phone : null,
      userId,
    );
    if (Object.keys(changes).length) {
      try {
        await this.database.db.update(users).set(changes).where(eq(users.id, userId));
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw ApiException.conflict('That e-mail or phone is already in use', 'CONTACT_TAKEN');
        }
        throw error;
      }
      // A changed contact is a changed sign-in: close the open sessions.
      if (changes.email !== undefined || changes.phone !== undefined) {
        await this.sessions.revokeAll(userId, 'contact_changed_by_staff');
      }
      await this.audit.record({
        action: 'user.updated_by_staff',
        actorUserId: staff.user.id,
        targetType: 'user',
        targetId: userId,
        ip: meta.ip,
        metadata: { fields: Object.keys(changes).filter((k) => !k.endsWith('VerifiedAt')) },
      });
    }
    return this.detail(userId);
  }

  /** Signs the account out everywhere (a lost phone, a shared device). */
  async closeSessions(staff: Authenticated, userId: string, meta: RequestMeta): Promise<void> {
    await this.requireEditable(staff, userId);
    await this.sessions.revokeAll(userId, 'closed_by_staff');
    await this.audit.record({
      action: 'user.sessions_closed_by_staff',
      actorUserId: staff.user.id,
      targetType: 'user',
      targetId: userId,
      ip: meta.ip,
    });
  }

  /** Deletes (anonymizes) the account with the same rules as when its owner does it. */
  async remove(staff: Authenticated, userId: string, meta: RequestMeta): Promise<void> {
    await this.requireEditable(staff, userId);
    await this.deletion.deleteUser(userId, staff.user.id, meta);
  }

  /** Not yourself, not staff (take the role away first), not a deleted account. */
  private async requireEditable(staff: Authenticated, userId: string): Promise<User> {
    const [user] = await this.database.db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new ApiException('NOT_FOUND', 'Account not found', HttpStatus.NOT_FOUND);
    if (user.id === staff.user.id || user.platformRole !== null || user.status === 'deleted') {
      throw ApiException.conflict('This account cannot be edited', 'ACCOUNT_NOT_EDITABLE');
    }
    return user;
  }

  private contact(kind: 'email' | 'phone', raw: string | null | undefined): string | null {
    if (raw === null || raw === undefined || !raw.trim()) return null;
    const value = kind === 'email' ? normalizeEmail(raw) : normalizePhone(raw);
    if (!value) {
      throw new ApiException(
        'VALIDATION_FAILED',
        kind === 'email' ? 'Invalid e-mail' : 'Invalid phone number',
        HttpStatus.BAD_REQUEST,
      );
    }
    return value;
  }

  private async requireContactsFree(
    email: string | null,
    phone: string | null,
    exceptUserId: string | null,
  ): Promise<void> {
    const clauses = [
      email ? eq(users.email, email) : undefined,
      phone ? eq(users.phone, phone) : undefined,
    ];
    const taken = clauses.filter((c) => c !== undefined);
    if (!taken.length) return;
    const [row] = await this.database.db
      .select({ id: users.id })
      .from(users)
      .where(and(or(...taken), exceptUserId ? ne(users.id, exceptUserId) : undefined))
      .limit(1);
    if (row) throw ApiException.conflict('That e-mail or phone is already in use', 'CONTACT_TAKEN');
  }

  private async inOrder(ids: string[]): Promise<AdminAccount[]> {
    const byId = new Map((await this.accounts(ids)).map((a) => [a.userId, a]));
    return ids.flatMap((id) => byId.get(id) ?? []);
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
      platformRole: u.platformRole,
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
