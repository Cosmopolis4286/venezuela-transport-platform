import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { supportTickets } from '../support/support-tickets.schema.js';
import { and, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { AppConfigService } from '../../config/app-config.service.js';
import { DatabaseService } from '../../database/database.service.js';
import { FILE_STORAGE, type FileStorage } from '../../storage/file-storage.js';
import { auditEvents } from '../audit/audit.schema.js';
import {
  bookingPassengers,
  tripWalkIns,
  bookings,
  problemReportMessages,
  problemReports,
  tripPositions,
} from '../bookings/bookings.schema.js';
import { otpChallenges, sessions, users } from '../identity/identity.schema.js';
import { inboxNotices, notifications } from '../notifications/notifications.schema.js';
import { roadReports } from '../road-reports/road-reports.schema.js';
import { vehicleInspectionPhotos } from '../credentials/credentials.schema.js';
import {
  accessCodes,
  organizationDocuments,
  organizations,
} from '../organizations/organizations.schema.js';
import {
  applicationDocuments,
  applications,
  documentRenewals,
} from '../onboarding/onboarding.schema.js';
import { lineReviews } from '../reviews/reviews.schema.js';
import { taxiRides } from '../taxi/taxi.schema.js';
import { telegramLinkCodes } from '../telegram/telegram.schema.js';
import { whatsappChats, whatsappMessages } from '../whatsapp/whatsapp.schema.js';

const SWEEP_EVERY_MS = 24 * 3_600_000;
const DAY_MS = 24 * 3_600_000;
/** Placeholder written over erased names and document numbers (the columns are NOT NULL). */
export const ERASED = '—';

/** Retention periods from docs/legal/conservacion-y-borrado.md. Change both together. */
export const RETENTION = {
  otpChallengesDays: 365,
  notificationsDays: 365,
  inboxDays: 90,
  auditEventsDays: 2 * 365,
  /** Revoked or expired sessions are useless; kept a month for incident review. */
  deadSessionsDays: 30,
  passengersYears: 10,
  taxiRidesYears: 5,
  /** After the review of an application that no longer works (rejected, or account deleted). */
  kycYears: 5,
  /** Papers of an organization that was rejected: the file goes this long after the decision (ADR-219). */
  rejectedOrganizationYears: 5,
  /** Guests that never bought nor asked for a taxi (ADR-034) are removed after a month. */
  emptyGuestsDays: 30,
  /** WhatsApp messages (ADR-038): kept briefly for support. */
  whatsappMessagesDays: 90,
  /** A WhatsApp chat (number, name, menu state) with no message for this long is deleted. */
  whatsappChatsDays: 365,
  /** Where a passenger was picked up at the door (ADR-054): only needed for the trip. */
  pickupDays: 30,
  /** What a passenger wrote in a problem report (ADR-059); the report itself stays for the counts. */
  problemCommentsYears: 2,
  /** A support request closed this long ago goes with its messages (ADR-344). */
  supportTicketsYears: 2,
  /** Access codes already used, expired or revoked (ADR-061): they hold a driver's name. */
  accessCodesDays: 90,
  /** Photos of a vehicle inspection (ADR-104); the inspection record itself stays. */
  inspectionPhotosDays: 365,
  /** Photo attached to a road report (ADR-137): it can show faces or plates. */
  roadEvidenceDays: 30,
} as const;

export interface RetentionResult {
  otpChallenges: number;
  notifications: number;
  auditEvents: number;
  sessions: number;
  passengers: number;
  taxiRides: number;
  applications: number;
  files: number;
  guests: number;
  whatsappMessages: number;
  whatsappChats: number;
  pickups: number;
  problemComments: number;
  supportTickets: number;
  accessCodes: number;
  positions: number;
  inspectionPhotos: number;
  roadEvidence: number;
  organizationFiles: number;
}

/**
 * Daily purge of the personal data whose retention period ended. Records the law requires to
 * keep for accounting (bookings, payments, settlements) are kept; only the personal data in them
 * is erased. Idempotent: safe to run on several instances or more than once.
 */
@Injectable()
export class RetentionService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(RetentionService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {}

  onApplicationBootstrap(): void {
    // Tests call sweep() themselves.
    if (this.config.get('NODE_ENV') === 'test') return;
    const run = (): void => {
      this.sweep()
        .then((result) => this.logger.log(`Retention sweep: ${JSON.stringify(result)}`))
        .catch((error: unknown) =>
          this.logger.error(`Retention sweep failed: ${(error as Error).message}`),
        );
    };
    // First run a few minutes after start, then once a day.
    setTimeout(run, 5 * 60_000).unref();
    this.timer = setInterval(run, SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  async sweep(now = new Date()): Promise<RetentionResult> {
    const db = this.database.db;
    const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
    const yearsAgo = (years: number) => {
      const date = new Date(now);
      date.setUTCFullYear(date.getUTCFullYear() - years);
      return date;
    };

    const otp = await db
      .delete(otpChallenges)
      .where(lt(otpChallenges.createdAt, daysAgo(RETENTION.otpChallengesDays)))
      .returning({ id: otpChallenges.id });
    const sent = await db
      .delete(notifications)
      .where(lt(notifications.createdAt, daysAgo(RETENTION.notificationsDays)))
      .returning({ id: notifications.id });
    // The bell only needs recent notices.
    await db.delete(inboxNotices).where(lt(inboxNotices.createdAt, daysAgo(RETENTION.inboxDays)));
    const audit = await db
      .delete(auditEvents)
      .where(lt(auditEvents.createdAt, daysAgo(RETENTION.auditEventsDays)))
      .returning({ id: auditEvents.id });
    const deadBefore = daysAgo(RETENTION.deadSessionsDays);
    const dead = await db
      .delete(sessions)
      .where(or(lt(sessions.revokedAt, deadBefore), lt(sessions.refreshExpiresAt, deadBefore)))
      .returning({ id: sessions.id });

    const passengers = await db
      .update(bookingPassengers)
      .set({ firstName: ERASED, lastName: ERASED, documentNumber: ERASED, birthDate: null })
      .where(
        and(
          lt(bookingPassengers.createdAt, yearsAgo(RETENTION.passengersYears)),
          ne(bookingPassengers.documentNumber, ERASED),
        ),
      )
      .returning({ id: bookingPassengers.id });

    // Passengers written down with no booking (ADR-319) go with the booked ones.
    await db
      .update(tripWalkIns)
      .set({ firstName: ERASED, lastName: ERASED, documentNumber: null })
      .where(
        and(
          lt(tripWalkIns.createdAt, yearsAgo(RETENTION.passengersYears)),
          ne(tripWalkIns.firstName, ERASED),
        ),
      );

    const rides = await db
      .update(taxiRides)
      .set({
        address: ERASED,
        notes: null,
        contactPhone: null,
        ratingComment: null,
        passengerRatingComment: null,
      })
      .where(
        and(
          lt(taxiRides.createdAt, yearsAgo(RETENTION.taxiRidesYears)),
          ne(taxiRides.address, ERASED),
        ),
      )
      .returning({ id: taxiRides.id });

    // Line reviews keep their stars; the words go with the rides' (ADR-073).
    await db
      .update(lineReviews)
      .set({ comment: null })
      .where(
        and(
          lt(lineReviews.createdAt, yearsAgo(RETENTION.taxiRidesYears)),
          isNotNull(lineReviews.comment),
        ),
      );

    // The buyer's contact phone goes with the passengers' data.
    await db
      .update(bookings)
      .set({ contactPhone: null })
      .where(
        and(
          lt(bookings.createdAt, yearsAgo(RETENTION.passengersYears)),
          isNotNull(bookings.contactPhone),
        ),
      );

    // The passenger's door is only needed for the trip (ADR-054).
    const pickups = await db
      .update(bookings)
      .set({ pickupReference: ERASED, pickupLatitude: null, pickupLongitude: null })
      .where(
        and(
          lt(bookings.arrivesAt, daysAgo(RETENTION.pickupDays)),
          isNotNull(bookings.pickupReference),
          ne(bookings.pickupReference, ERASED),
        ),
      )
      .returning({ id: bookings.id });

    // What passengers wrote in problem reports goes after two years (ADR-059).
    const problems = await db
      .update(problemReports)
      .set({ comment: null })
      .where(
        and(
          lt(problemReports.createdAt, yearsAgo(RETENTION.problemCommentsYears)),
          isNotNull(problemReports.comment),
        ),
      )
      .returning({ id: problemReports.id });

    // The thread of a report goes with its comment, after two years (ADR-345).
    const threads = await db
      .delete(problemReportMessages)
      .where(lt(problemReportMessages.createdAt, yearsAgo(RETENTION.problemCommentsYears)))
      .returning({ id: problemReportMessages.id });

    // Support requests closed for two years go with their messages (they cascade), ADR-344.
    const closedTickets = await db
      .delete(supportTickets)
      .where(
        and(
          eq(supportTickets.status, 'closed'),
          lt(supportTickets.closedAt, yearsAgo(RETENTION.supportTicketsYears)),
        ),
      )
      .returning({ id: supportTickets.id });

    // Access codes that are no longer usable go after 90 days (ADR-061).
    const spentCodes = await db
      .delete(accessCodes)
      .where(
        and(
          lt(accessCodes.expiresAt, daysAgo(RETENTION.accessCodesDays)),
          lt(accessCodes.createdAt, daysAgo(RETENTION.accessCodesDays)),
        ),
      )
      .returning({ id: accessCodes.id });

    // A live-map position nobody erased (the driver never marked the arrival), ADR-062.
    const positions = await db
      .delete(tripPositions)
      .where(
        and(
          isNotNull(tripPositions.locatedAt),
          lt(tripPositions.locatedAt, new Date(Date.now() - 6 * 3_600_000)),
        ),
      )
      .returning({ tripId: tripPositions.tripId });

    const { applications: erased, files } = await this.eraseKyc(yearsAgo(RETENTION.kycYears));

    const guests = await db
      .delete(users)
      .where(
        and(
          eq(users.guest, true),
          lt(users.createdAt, daysAgo(RETENTION.emptyGuestsDays)),
          sql`not exists (select 1 from ${bookings} where ${bookings.userId} = ${users.id})`,
          sql`not exists (select 1 from ${taxiRides} where ${taxiRides.passengerUserId} = ${users.id})`,
        ),
      )
      .returning({ id: users.id });

    const chatMessages = await db
      .delete(whatsappMessages)
      .where(lt(whatsappMessages.createdAt, daysAgo(RETENTION.whatsappMessagesDays)))
      .returning({ id: whatsappMessages.id });
    const chats = await db
      .delete(whatsappChats)
      .where(lt(whatsappChats.lastInboundAt, daysAgo(RETENTION.whatsappChatsDays)))
      .returning({ id: whatsappChats.id });

    // Connect codes nobody used (ADR-086); the connected chats stay until the person disconnects.
    await db.delete(telegramLinkCodes).where(lt(telegramLinkCodes.expiresAt, daysAgo(1)));

    // Inspection photos: the file first, then the row, so a failure leaves a row to retry.
    const oldPhotos = await db
      .select({ id: vehicleInspectionPhotos.id, storageKey: vehicleInspectionPhotos.storageKey })
      .from(vehicleInspectionPhotos)
      .where(lt(vehicleInspectionPhotos.createdAt, daysAgo(RETENTION.inspectionPhotosDays)));
    for (const photo of oldPhotos) {
      await this.storage.delete(photo.storageKey);
      await db.delete(vehicleInspectionPhotos).where(eq(vehicleInspectionPhotos.id, photo.id));
    }

    // Road report photos (ADR-137): the file first, then the reference; the report stays.
    const oldEvidence = await db
      .select({ id: roadReports.id, key: roadReports.evidenceKey })
      .from(roadReports)
      .where(
        and(
          isNotNull(roadReports.evidenceKey),
          lt(roadReports.createdAt, daysAgo(RETENTION.roadEvidenceDays)),
        ),
      );
    for (const item of oldEvidence) {
      await this.storage.delete(item.key!);
      await db
        .update(roadReports)
        .set({ evidenceKey: null, evidenceContentType: null })
        .where(eq(roadReports.id, item.id));
    }

    // Papers of rejected organizations (ADR-219): the file first, then the mark; the record of
    // what was handed in and decided stays.
    const organizationFiles = await this.eraseRejectedOrganizationFiles(
      yearsAgo(RETENTION.rejectedOrganizationYears),
    );

    return {
      otpChallenges: otp.length,
      notifications: sent.length,
      auditEvents: audit.length,
      sessions: dead.length,
      passengers: passengers.length,
      taxiRides: rides.length,
      applications: erased,
      files,
      guests: guests.length,
      whatsappMessages: chatMessages.length,
      whatsappChats: chats.length,
      pickups: pickups.length,
      problemComments: problems.length + threads.length,
      supportTickets: closedTickets.length,
      accessCodes: spentCodes.length,
      positions: positions.length,
      inspectionPhotos: oldPhotos.length,
      roadEvidence: oldEvidence.length,
      organizationFiles,
    };
  }

  /**
   * Files of organizations rejected before `before`. Organizations that work (active, suspended or
   * waiting for review) keep their papers: they are the basis of the affiliation.
   */
  private async eraseRejectedOrganizationFiles(before: Date): Promise<number> {
    const db = this.database.db;
    const old = await db
      .select({ id: organizationDocuments.id, storageKey: organizationDocuments.storageKey })
      .from(organizationDocuments)
      .innerJoin(organizations, eq(organizations.id, organizationDocuments.organizationId))
      .where(
        and(
          eq(organizations.status, 'rejected'),
          isNotNull(organizations.reviewedAt),
          lt(organizations.reviewedAt, before),
          isNull(organizationDocuments.erasedAt),
        ),
      );
    let erased = 0;
    for (const document of old) {
      try {
        await this.storage.delete(document.storageKey);
        await db
          .update(organizationDocuments)
          .set({ erasedAt: new Date() })
          .where(eq(organizationDocuments.id, document.id));
        erased += 1;
      } catch (error) {
        this.logger.warn(
          `Could not delete organization file ${document.id}: ${(error as Error).message}`,
        );
      }
    }
    return erased;
  }

  /**
   * KYC files and data of applications reviewed before `before` that no longer belong to someone
   * working: rejected ones, and any whose account was deleted.
   */
  private async eraseKyc(before: Date): Promise<{ applications: number; files: number }> {
    const db = this.database.db;
    const expired = await db
      .select({ id: applications.id })
      .from(applications)
      .innerJoin(users, eq(users.id, applications.userId))
      .where(
        and(
          isNotNull(applications.reviewedAt),
          lt(applications.reviewedAt, before),
          ne(applications.documentNumber, ERASED),
          or(eq(applications.status, 'rejected'), eq(users.status, 'deleted')),
        ),
      );
    if (!expired.length) return { applications: 0, files: 0 };
    const ids = expired.map((a) => a.id);
    const documents = await db
      .select({ id: applicationDocuments.id, storageKey: applicationDocuments.storageKey })
      .from(applicationDocuments)
      .where(inArray(applicationDocuments.applicationId, ids));
    // Files first: if deleting one fails, the row stays and the next sweep retries it.
    let files = 0;
    for (const document of documents) {
      try {
        await this.storage.delete(document.storageKey);
        await db.delete(applicationDocuments).where(eq(applicationDocuments.id, document.id));
        files += 1;
      } catch (error) {
        this.logger.warn(`Could not delete KYC file ${document.id}: ${(error as Error).message}`);
      }
    }
    // Renewals (ADR-042): the pending ones still keep a file of their own.
    const renewals = await db
      .select({ id: documentRenewals.id, storageKey: documentRenewals.storageKey })
      .from(documentRenewals)
      .where(inArray(documentRenewals.applicationId, ids));
    for (const renewal of renewals) {
      try {
        if (renewal.storageKey) await this.storage.delete(renewal.storageKey);
        await db.delete(documentRenewals).where(eq(documentRenewals.id, renewal.id));
        files += 1;
      } catch (error) {
        this.logger.warn(`Could not delete KYC file ${renewal.id}: ${(error as Error).message}`);
      }
    }
    const remaining = await db
      .select({ applicationId: applicationDocuments.applicationId })
      .from(applicationDocuments)
      .where(inArray(applicationDocuments.applicationId, ids));
    const pending = new Set(remaining.map((d) => d.applicationId));
    const done = ids.filter((id) => !pending.has(id));
    if (done.length) {
      await db
        .update(applications)
        .set({
          firstName: ERASED,
          lastName: ERASED,
          documentNumber: ERASED,
          birthDate: '1900-01-01',
          state: null,
          city: null,
          vehicle: null,
          reviewNotes: null,
          updatedAt: sql`now()`,
        })
        .where(inArray(applications.id, done));
    }
    return { applications: done.length, files };
  }
}
