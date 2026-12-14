import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  REFERRAL_CODE_LENGTH,
  REFERRAL_CODE_PATTERN,
  REFERRAL_CREDIT_DAYS,
  REFERRER_CREDITS_PER_MONTH,
  normalizeReferralCode,
  type ReferralSummary,
} from '@vtp/shared-types';
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService, type Transaction } from '../../database/database.service.js';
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
 * Referral program (ADR-112): personal codes, who invited whom, and the service-fee waivers both
 * sides earn. No cash moves; a waiver is taken by the next booking and given back if that booking
 * expires or is cancelled before it was paid.
 */
@Injectable()
export class ReferralsService {
  constructor(private readonly database: DatabaseService) {}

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
}
