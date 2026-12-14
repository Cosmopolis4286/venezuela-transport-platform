import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  REFERRAL_CODE_LENGTH,
  REFERRAL_CODE_PATTERN,
  REFERRAL_CREDIT_DAYS,
  REFERRER_CREDITS_PER_MONTH,
  normalizeReferralCode,
  type AdminReferralSettings,
  type ReferralSummary,
} from '@vtp/shared-types';
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import {
  DatabaseService,
  type Database,
  type Transaction,
} from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { recordChanges } from '../history/history.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { platformSettings } from '../settlements/settlements.schema.js';
import { bookings } from '../bookings/bookings.schema.js';
import { feeCredits, referralCodes, referrals } from './referrals.schema.js';

/** Letters and digits without look-alikes (no I, O, 0, 1). */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const DAY_MS = 86_400_000;

function newCode(): string {
  let code = '';
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

const isUniqueViolation = (error: unknown) =>
  (error as { code?: string; cause?: { code?: string } })?.code === '23505' ||
  (error as { cause?: { code?: string } })?.cause?.code === '23505';

/**
 * Referral program (ADR-113): personal codes, who invited whom, and the service-fee waivers both
 * sides earn. No cash moves; a waiver is taken by the next booking and given back if that booking
 * expires or is cancelled before it was paid.
 */
@Injectable()
export class ReferralsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** The program is on. Off by default: an administrator turns it on (ADR-113). */
  async isEnabled(db: Database | Transaction = this.database.db): Promise<boolean> {
    const [row] = await db
      .select({ enabled: platformSettings.referralsEnabled })
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    return row?.enabled ?? false;
  }

  /** The person's code, made the first time it is asked for. */
  async codeFor(userId: string): Promise<string> {
    const db = this.database.db;
    for (let attempt = 0; attempt < 8; attempt++) {
      const [existing] = await db
        .select({ code: referralCodes.code })
        .from(referralCodes)
        .where(eq(referralCodes.userId, userId));
      if (existing) return existing.code;
      try {
        await db
          .insert(referralCodes)
          .values({ userId, code: newCode() })
          .onConflictDoNothing({ target: referralCodes.userId });
      } catch (error) {
        // Another person got this code first: draw again.
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new ApiException(
      'INTERNAL_ERROR',
      'Could not make a code',
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }

  /** Waivers the person can still use: not expired, and not held by a live or paid booking. */
  private availableWhere(userId: string) {
    return and(
      eq(feeCredits.userId, userId),
      gt(feeCredits.expiresAt, sql`now()`),
      or(
        isNull(feeCredits.usedBookingId),
        and(inArray(bookings.status, ['expired', 'cancelled']), isNull(bookings.confirmedAt)),
      ),
    );
  }

  async summary(userId: string): Promise<ReferralSummary> {
    if (!(await this.isEnabled())) {
      return {
        enabled: false,
        code: '',
        referredBy: false,
        canApplyCode: false,
        invited: 0,
        rewarded: 0,
        availableCredits: 0,
        nextCreditExpiresAt: null,
        creditDays: REFERRAL_CREDIT_DAYS,
        monthlyCap: REFERRER_CREDITS_PER_MONTH,
      };
    }
    const code = await this.codeFor(userId);
    const db = this.database.db;
    const [[inviter], [invited], [rewarded], [available], [paid]] = await Promise.all([
      db.select({ id: referrals.id }).from(referrals).where(eq(referrals.referredUserId, userId)),
      db.select({ n: count() }).from(referrals).where(eq(referrals.referrerUserId, userId)),
      db
        .select({ n: count() })
        .from(referrals)
        .where(and(eq(referrals.referrerUserId, userId), eq(referrals.status, 'rewarded'))),
      db
        .select({ n: count(), next: sql<Date | null>`min(${feeCredits.expiresAt})` })
        .from(feeCredits)
        .leftJoin(bookings, eq(bookings.id, feeCredits.usedBookingId))
        .where(this.availableWhere(userId)),
      db
        .select({ n: count() })
        .from(bookings)
        .where(and(eq(bookings.userId, userId), isNotNull(bookings.confirmedAt))),
    ]);
    return {
      enabled: true,
      code,
      referredBy: Boolean(inviter),
      canApplyCode: !inviter && (paid?.n ?? 0) === 0,
      invited: invited?.n ?? 0,
      rewarded: rewarded?.n ?? 0,
      availableCredits: available?.n ?? 0,
      nextCreditExpiresAt: available?.next ? new Date(available.next).toISOString() : null,
      creditDays: REFERRAL_CREDIT_DAYS,
      monthlyCap: REFERRER_CREDITS_PER_MONTH,
    };
  }

  /** The person enters a friend's code: the friend is recorded and this person earns a waiver. */
  async apply(userId: string, input: string): Promise<ReferralSummary> {
    if (!(await this.isEnabled())) {
      throw ApiException.conflict('The referral program is off', 'REFERRALS_DISABLED');
    }
    const code = normalizeReferralCode(input);
    if (!REFERRAL_CODE_PATTERN.test(code)) {
      throw ApiException.conflict('Unknown invitation code', 'REFERRAL_CODE_UNKNOWN');
    }
    const db = this.database.db;
    const [owner] = await db
      .select({ userId: referralCodes.userId })
      .from(referralCodes)
      .where(eq(referralCodes.code, code));
    if (!owner) throw ApiException.conflict('Unknown invitation code', 'REFERRAL_CODE_UNKNOWN');
    if (owner.userId === userId) {
      throw ApiException.conflict('That is your own code', 'REFERRAL_OWN_CODE');
    }
    const [already] = await db
      .select({ id: referrals.id })
      .from(referrals)
      .where(eq(referrals.referredUserId, userId));
    if (already) {
      throw ApiException.conflict('A code was already applied', 'REFERRAL_ALREADY_APPLIED');
    }
    const [paid] = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.userId, userId), isNotNull(bookings.confirmedAt)))
      .limit(1);
    if (paid) {
      throw ApiException.conflict('Only before the first paid booking', 'REFERRAL_NOT_NEW');
    }
    try {
      await db.transaction(async (tx) => {
        const [referral] = await tx
          .insert(referrals)
          .values({ referrerUserId: owner.userId, referredUserId: userId })
          .returning({ id: referrals.id });
        await tx.insert(feeCredits).values({
          userId,
          referralId: referral!.id,
          source: 'referred',
          expiresAt: new Date(Date.now() + REFERRAL_CREDIT_DAYS * DAY_MS),
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw ApiException.conflict('A code was already applied', 'REFERRAL_ALREADY_APPLIED');
      }
      throw error;
    }
    return this.summary(userId);
  }

  /**
   * Locks one waiver for a booking being made, inside its transaction: null when there is none.
   * Locked rows are skipped, so two bookings at once never share a waiver. Call `attach` once the
   * booking row exists.
   */
  async reserve(tx: Transaction, userId: string): Promise<string | null> {
    // Off: bookings pay the fee. Waivers already earned wait, and expire on their own.
    if (!(await this.isEnabled(tx))) return null;
    const [credit] = await tx
      .select({ id: feeCredits.id })
      .from(feeCredits)
      .leftJoin(bookings, eq(bookings.id, feeCredits.usedBookingId))
      .where(this.availableWhere(userId))
      .orderBy(asc(feeCredits.expiresAt))
      .limit(1)
      .for('update', { of: feeCredits, skipLocked: true });
    return credit?.id ?? null;
  }

  async attach(tx: Transaction, creditId: string, bookingId: string): Promise<void> {
    await tx
      .update(feeCredits)
      .set({ usedBookingId: bookingId })
      .where(eq(feeCredits.id, creditId));
  }

  /**
   * The invited person's booking was paid: the person who invited them earns a waiver (once, up
   * to the monthly cap). Runs inside the payment's transaction.
   */
  async onBookingPaid(tx: Transaction, userId: string, bookingId: string): Promise<void> {
    if (!(await this.isEnabled(tx))) return;
    const [referral] = await tx
      .select()
      .from(referrals)
      .where(and(eq(referrals.referredUserId, userId), eq(referrals.status, 'pending')))
      .for('update');
    if (!referral) return;
    const [month] = await tx
      .select({ n: count() })
      .from(feeCredits)
      .where(
        and(
          eq(feeCredits.userId, referral.referrerUserId),
          eq(feeCredits.source, 'referrer'),
          sql`${feeCredits.createdAt} >= date_trunc('month', now() at time zone 'America/Caracas') at time zone 'America/Caracas'`,
        ),
      );
    // Over the cap: it stays pending and counts when a later month has room.
    if ((month?.n ?? 0) >= REFERRER_CREDITS_PER_MONTH) return;
    await tx
      .update(referrals)
      .set({ status: 'rewarded', rewardedAt: new Date(), qualifyingBookingId: bookingId })
      .where(eq(referrals.id, referral.id));
    await tx.insert(feeCredits).values({
      userId: referral.referrerUserId,
      referralId: referral.id,
      source: 'referrer',
      expiresAt: new Date(Date.now() + REFERRAL_CREDIT_DAYS * DAY_MS),
    });
  }

  /** Who earned a waiver from this booking being paid, to tell them (after the commit). */
  async rewardedBy(bookingId: string): Promise<string | null> {
    const [row] = await this.database.db
      .select({ referrerUserId: referrals.referrerUserId })
      .from(referrals)
      .where(and(eq(referrals.qualifyingBookingId, bookingId), eq(referrals.status, 'rewarded')));
    return row?.referrerUserId ?? null;
  }

  // --- Administration -------------------------------------------------------------------------

  async adminSettings(): Promise<AdminReferralSettings> {
    const db = this.database.db;
    const [[settings], [codes], [people], [rewarded], [issued], [used]] = await Promise.all([
      db
        .select({
          enabled: platformSettings.referralsEnabled,
          updatedAt: platformSettings.updatedAt,
        })
        .from(platformSettings)
        .where(eq(platformSettings.id, 1)),
      db.select({ n: count() }).from(referralCodes),
      db.select({ n: count() }).from(referrals),
      db.select({ n: count() }).from(referrals).where(eq(referrals.status, 'rewarded')),
      db.select({ n: count() }).from(feeCredits),
      db.select({ n: count() }).from(feeCredits).where(isNotNull(feeCredits.usedBookingId)),
    ]);
    return {
      enabled: settings?.enabled ?? false,
      stats: {
        codes: codes?.n ?? 0,
        referrals: people?.n ?? 0,
        rewarded: rewarded?.n ?? 0,
        creditsIssued: issued?.n ?? 0,
        creditsUsed: used?.n ?? 0,
      },
      updatedAt: settings?.updatedAt?.toISOString() ?? null,
    };
  }

  /** Turns the program on or off; recorded in the audit log and the change history. */
  async setEnabled(
    auth: Authenticated,
    enabled: boolean,
    meta: RequestMeta,
  ): Promise<AdminReferralSettings> {
    await this.database.db.transaction(async (tx) => {
      const before = await this.isEnabled(tx);
      await tx
        .update(platformSettings)
        .set({ referralsEnabled: enabled, updatedByUserId: auth.user.id })
        .where(eq(platformSettings.id, 1));
      await recordChanges(tx, {
        entity: 'referral_program',
        userId: auth.user.id,
        changes: [{ key: 'enabled', from: { enabled: before }, to: { enabled } }],
      });
    });
    await this.audit.record({
      action: enabled ? 'referrals.enabled' : 'referrals.disabled',
      actorUserId: auth.user.id,
      targetType: 'platform_settings',
      ip: meta.ip,
    });
    return this.adminSettings();
  }
}
