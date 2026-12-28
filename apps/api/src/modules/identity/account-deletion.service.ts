import {
  driverExpenses,
  driverOwnRides,
  driverOdometers,
  maintenanceItems,
} from '../driver-tools/driver-tools.schema.js';
import { supportTickets } from '../support/support-tickets.schema.js';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gt, inArray, isNotNull, or } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { AuditService } from '../audit/audit.service.js';
import {
  bookingPassengers,
  bookings,
  problemReportMessages,
  problemReports,
} from '../bookings/bookings.schema.js';
import { driverAdvances } from '../advances/advances.schema.js';
import { driverLevelChanges, driverLevelStatus } from '../driver-levels/driver-levels.schema.js';
import { vehicles } from '../fleet/fleet.schema.js';
import { vehicleDriverAdvances } from '../fleet/vehicle-advances.schema.js';
import {
  inboxNotices,
  notificationMutes,
  notificationQuietHours,
  pushDevices,
} from '../notifications/notifications.schema.js';
import { staffCredentials } from '../credentials/credentials.schema.js';
import { telegramChats, telegramLinkCodes } from '../telegram/telegram.schema.js';
import { driverPhotos } from '../onboarding/onboarding.schema.js';
import { accessCodes, memberships } from '../organizations/organizations.schema.js';
import { roadReports } from '../road-reports/road-reports.schema.js';
import { payments } from '../payments/payments.schema.js';
import { lineReviews } from '../reviews/reviews.schema.js';
import { driverAnnouncements, driverPresence, taxiRides } from '../taxi/taxi.schema.js';
import { feeCredits, referralCodes } from '../referrals/referrals.schema.js';
import { searchAlerts } from '../waitlist/search-alerts.schema.js';
import { tourismBookings, tourismDepartures, tourismReviews } from '../tourism/tourism.schema.js';
import { tripPacks } from '../trip-packs/trip-packs.schema.js';
import {
  mfaRecoveryCodes,
  otpChallenges,
  passkeyChallenges,
  passkeys,
  sessions,
  users,
} from './identity.schema.js';
import type { Authenticated, RequestMeta } from './sessions.service.js';

const conflict = ApiException.conflict;

/**
 * Deletes an account at its owner's request (docs/legal/conservacion-y-borrado.md): erases the
 * personal data of the account and ends its access. Records the law requires keeping (bookings,
 * payments, passenger lists, KYC files) stay, no longer tied to an active account.
 */
@Injectable()
export class AccountDeletionService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  async delete(auth: Authenticated, meta: RequestMeta): Promise<void> {
    return this.deleteUser(auth.user.id, auth.user.id, meta);
  }

  /** Staff delete another account (ADR-150): the same erasure and the same refusals. */
  async deleteUser(userId: string, actorUserId: string, meta: RequestMeta): Promise<void> {
    let profilePhotoKey: string | null = null;
    await this.database.db.transaction(async (tx) => {
      // Lock the account so a booking or payment cannot start while it is being deleted.
      const [user] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
      if (!user || user.status === 'deleted') return;
      profilePhotoKey = user.profilePhotoKey;

      const [trips] = await tx
        .select({ n: count() })
        .from(bookings)
        .where(
          and(
            eq(bookings.userId, userId),
            eq(bookings.status, 'confirmed'),
            gt(bookings.departsAt, new Date()),
          ),
        );
      const [taxis] = await tx
        .select({ n: count() })
        .from(taxiRides)
        .where(
          and(
            eq(taxiRides.passengerUserId, userId),
            inArray(taxiRides.status, ['requested', 'accepted', 'in_progress']),
          ),
        );
      const [outings] = await tx
        .select({ n: count() })
        .from(tourismBookings)
        .innerJoin(tourismDepartures, eq(tourismDepartures.id, tourismBookings.departureId))
        .where(
          and(
            eq(tourismBookings.userId, userId),
            eq(tourismBookings.status, 'confirmed'),
            gt(tourismDepartures.startsAt, new Date()),
          ),
        );
      if ((trips?.n ?? 0) > 0 || (taxis?.n ?? 0) > 0 || (outings?.n ?? 0) > 0) {
        throw conflict('Cancel or take your upcoming trips first', 'ACCOUNT_HAS_TRIPS');
      }
      const [money] = await tx
        .select({ n: count() })
        .from(payments)
        .where(
          and(
            eq(payments.userId, userId),
            or(eq(payments.status, 'reported'), eq(payments.status, 'refund_due')),
          ),
        );
      if ((money?.n ?? 0) > 0) {
        throw conflict('A payment is being checked or refunded', 'ACCOUNT_HAS_REFUNDS');
      }
      const owned = await tx
        .select({ organizationId: memberships.organizationId })
        .from(memberships)
        .where(and(eq(memberships.userId, userId), eq(memberships.role, 'owner')));
      for (const { organizationId } of owned) {
        const [owners] = await tx
          .select({ n: count() })
          .from(memberships)
          .where(
            and(eq(memberships.organizationId, organizationId), eq(memberships.role, 'owner')),
          );
        if ((owners?.n ?? 0) <= 1) {
          throw conflict(
            'Hand the organization to another owner first',
            'ACCOUNT_OWNS_ORGANIZATION',
          );
        }
      }

      // Unpaid trip packs are cancelled; paid ones lose their unused trips (packs are not
      // refunded, ADR-028).
      const unpaidPacks = await tx
        .update(tripPacks)
        .set({ status: 'cancelled', paymentDueAt: null, updatedAt: new Date() })
        .where(and(eq(tripPacks.userId, userId), eq(tripPacks.status, 'pending_payment')))
        .returning({ id: tripPacks.id });
      if (unpaidPacks.length) {
        await tx
          .update(payments)
          .set({ status: 'cancelled' })
          .where(
            and(
              inArray(
                payments.tripPackId,
                unpaidPacks.map((p) => p.id),
              ),
              eq(payments.status, 'pending'),
            ),
          );
      }

      // Unpaid tourism bookings are cancelled and every one forgets who booked (ADR-262).
      const unpaidTourism = await tx
        .update(tourismBookings)
        .set({ status: 'cancelled', paymentDueAt: null })
        .where(
          and(eq(tourismBookings.userId, userId), eq(tourismBookings.status, 'pending_payment')),
        )
        .returning({ id: tourismBookings.id });
      if (unpaidTourism.length) {
        await tx
          .update(payments)
          .set({ status: 'cancelled' })
          .where(
            and(
              inArray(
                payments.tourismBookingId,
                unpaidTourism.map((b) => b.id),
              ),
              eq(payments.status, 'pending'),
            ),
          );
      }
      await tx
        .update(tourismBookings)
        .set({ contactName: 'Cuenta eliminada', contactPhone: '' })
        .where(eq(tourismBookings.userId, userId));
      // Opinions stay (as «Viajero»), without the free text a person wrote.
      await tx
        .update(tourismReviews)
        .set({ comment: null })
        .where(eq(tourismReviews.userId, userId));

      // Unpaid holds are released, as if the person cancelled them.
      const held = await tx
        .update(bookings)
        .set({ status: 'cancelled', cancelledAt: new Date(), expiresAt: null })
        .where(and(eq(bookings.userId, userId), eq(bookings.status, 'held')))
        .returning({ id: bookings.id });
      if (held.length) {
        await tx
          .update(bookingPassengers)
          .set({ active: false })
          .where(
            inArray(
              bookingPassengers.bookingId,
              held.map((b) => b.id),
            ),
          );
        await tx
          .update(payments)
          .set({ status: 'cancelled' })
          .where(
            and(
              inArray(
                payments.bookingId,
                held.map((b) => b.id),
              ),
              eq(payments.status, 'pending'),
            ),
          );
      }

      const contacts = [user.email, user.phone].filter((c): c is string => Boolean(c));
      if (contacts.length) {
        await tx.delete(otpChallenges).where(inArray(otpChallenges.destination, contacts));
      }
      await tx
        .update(sessions)
        .set({ revokedAt: new Date(), revokedReason: 'account_deleted' })
        .where(eq(sessions.userId, userId));
      await tx.delete(passkeys).where(eq(passkeys.userId, userId));
      await tx.delete(passkeyChallenges).where(eq(passkeyChallenges.userId, userId));
      await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
      await tx.delete(pushDevices).where(eq(pushDevices.userId, userId));
      await tx.delete(notificationMutes).where(eq(notificationMutes.userId, userId));
      await tx.delete(notificationQuietHours).where(eq(notificationQuietHours.userId, userId));
      await tx.delete(inboxNotices).where(eq(inboxNotices.userId, userId));
      // Connected Telegram chats and their pending connect codes (ADR-086).
      // The invitation code and the unused fee waivers go; who invited whom is only user ids.
      await tx.delete(searchAlerts).where(eq(searchAlerts.userId, userId));
      await tx.delete(referralCodes).where(eq(referralCodes.userId, userId));
      await tx.delete(feeCredits).where(eq(feeCredits.userId, userId));
      await tx.delete(telegramChats).where(eq(telegramChats.userId, userId));
      await tx.delete(telegramLinkCodes).where(eq(telegramLinkCodes.userId, userId));
      // Support requests carry what the person wrote to support: they go (ADR-237).
      await tx.delete(supportTickets).where(eq(supportTickets.userId, userId));
      // Staff QR credentials stop working (ADR-087).
      await tx.delete(staffCredentials).where(eq(staffCredentials.userId, userId));
      // A driver's private tools (ADR-076) and their level history (ADR-075).
      await tx.delete(driverExpenses).where(eq(driverExpenses.userId, userId));
      await tx.delete(driverOwnRides).where(eq(driverOwnRides.userId, userId));
      await tx.delete(maintenanceItems).where(eq(maintenanceItems.userId, userId));
      await tx.delete(driverOdometers).where(eq(driverOdometers.userId, userId));
      await tx.delete(driverLevelStatus).where(eq(driverLevelStatus.userId, userId));
      await tx.delete(driverLevelChanges).where(eq(driverLevelChanges.userId, userId));
      // A company's vales to a driver stay as money records, no longer tied to the person (ADR-341).
      await tx
        .update(vehicleDriverAdvances)
        .set({ driverUserId: null, driverName: null })
        .where(eq(vehicleDriverAdvances.driverUserId, userId));
      // Advances stay as money records (ADR-311); the free text the driver wrote goes.
      await tx.update(driverAdvances).set({ note: null }).where(eq(driverAdvances.userId, userId));
      // What the person wrote about lines and passengers can name people: the stars stay, the
      // words go (ADR-073).
      await tx
        .update(lineReviews)
        .set({ comment: null })
        .where(eq(lineReviews.authorUserId, userId));
      await tx
        .update(taxiRides)
        .set({ ratingComment: null })
        .where(eq(taxiRides.passengerUserId, userId));
      await tx
        .update(taxiRides)
        .set({ passengerRatingComment: null })
        .where(eq(taxiRides.driverUserId, userId));
      await tx.delete(driverPresence).where(eq(driverPresence.userId, userId));
      await tx.delete(driverAnnouncements).where(eq(driverAnnouncements.driverUserId, userId));
      // Fiscal documents (`invoices`) keep the buyer's name and ID: the tax code requires keeping
      // issued invoices, and a paid booking's draft is issued all the same (ADR-031).
      await tx
        .update(bookings)
        .set({
          billingName: null,
          billingIdType: null,
          billingIdNumber: null,
          billingAddress: null,
          // Where the passenger lives (door pickup, ADR-054).
          pickupReference: null,
          pickupLatitude: null,
          pickupLongitude: null,
        })
        .where(eq(bookings.userId, userId));
      // What the passenger wrote in a problem report (ADR-059); the report stays for the counts.
      await tx
        .update(problemReports)
        .set({ comment: null })
        .where(eq(problemReports.userId, userId));
      // Their replies on the report's thread too (ADR-345); the company's answers stay.
      await tx
        .delete(problemReportMessages)
        .where(
          and(
            eq(problemReportMessages.authorUserId, userId),
            eq(problemReportMessages.fromCompany, false),
          ),
        );
      // Codes a company issued to this driver hold their name (ADR-061).
      await tx.delete(accessCodes).where(eq(accessCodes.userId, userId));
      await tx.delete(memberships).where(eq(memberships.userId, userId));
      // An independent driver's vehicles (ADR-039) stop running and are no longer tied to them.
      await tx
        .update(vehicles)
        .set({ ownerUserId: null, active: false })
        .where(eq(vehicles.ownerUserId, userId));
      await tx
        .update(users)
        .set({
          email: null,
          emailVerifiedAt: null,
          phone: null,
          phoneVerifiedAt: null,
          passwordHash: null,
          mfaSecretEncrypted: null,
          mfaEnabledAt: null,
          firstName: null,
          lastName: null,
          profilePhotoKey: null,
          profilePhotoContentType: null,
          profilePhotoUpdatedAt: null,
          platformRole: null,
          status: 'deleted',
          deletedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
    });
    if (profilePhotoKey) await this.storage.delete(profilePhotoKey).catch(() => undefined);
    // The driver's photo is not a record the law keeps (ADR-053): row and file go.
    const photos = await this.database.db
      .delete(driverPhotos)
      .where(eq(driverPhotos.userId, userId))
      .returning({ storageKey: driverPhotos.storageKey });
    for (const { storageKey } of photos) {
      if (storageKey) await this.storage.delete(storageKey).catch(() => undefined);
    }
    // Road-report photos can show faces or plates: they go too; the reports stay anonymous.
    const reported = await this.database.db
      .select({ id: roadReports.id, key: roadReports.evidenceKey })
      .from(roadReports)
      .where(and(eq(roadReports.reporterUserId, userId), isNotNull(roadReports.evidenceKey)));
    for (const { id, key } of reported) {
      if (!key) continue;
      await this.storage.delete(key).catch(() => undefined);
      await this.database.db
        .update(roadReports)
        .set({ evidenceKey: null, evidenceContentType: null })
        .where(eq(roadReports.id, id));
    }
    await this.audit.record({
      action: 'user.deleted',
      actorUserId,
      targetType: 'user',
      targetId: userId,
      ip: meta.ip,
    });
  }
}
