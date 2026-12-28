import { HttpStatus, Injectable } from '@nestjs/common';
import {
  PROBLEM_FOLLOWUP_DAYS,
  PROBLEM_MAX_FOLLOWUPS,
  PROBLEM_REMINDER_GAP_HOURS,
  PROBLEM_TEXT_MAX,
  PROBLEM_WINDOW_DAYS,
  type CreateProblemReportRequest,
  type MyProblemReport,
  type ProblemReport,
  type PlatformProblemReport,
  type CreateProblemFollowUpRequest,
  type ProblemReportHistoryEntry,
  type ProblemReportMessage,
  type ProblemStatus,
  rolesWith,
  ORGANIZATION_ROLES,
  type ResolveProblemReportRequest,
} from '@vtp/shared-types';
import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { auditEvents } from '../audit/audit.schema.js';
import { users } from '../identity/identity.schema.js';
import { drivers } from './bookings.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routes } from '../network/network.schema.js';
import { memberships, organizations } from '../organizations/organizations.schema.js';
import { vehicles } from '../fleet/fleet.schema.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import {
  bookings,
  problemReportMessages,
  problemReports,
  tripDeviations,
  tripStopArrivals,
  trips,
  type ProblemReportRow,
} from './bookings.schema.js';
import { summarizeRouteDeviations } from './route-deviation-summary.js';

const DAY_MS = 24 * 3_600_000;
const HOUR_MS = 3_600_000;

/** Who answers reports in a company: its owner and every role that dispatches. */
const RESPONDER_ROLES = [
  ...new Set(['owner' as const, ...rolesWith('operations.dispatch')]),
].filter((role) => (ORGANIZATION_ROLES as readonly string[]).includes(role));

const notFound = () => new ApiException('NOT_FOUND', 'Report not found', HttpStatus.NOT_FOUND);
const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

const mine = (
  row: ProblemReportRow,
): Omit<MyProblemReport, 'history' | 'messages' | 'canFollowUp'> => ({
  id: row.id,
  kind: row.kind,
  status: row.status,
  resolution: row.resolution,
  createdAt: row.createdAt.toISOString(),
  resolvedAt: row.resolvedAt?.toISOString() ?? null,
});

/**
 * Problem reports on bus and car trips (ADR-059): the passenger reports from their paid booking,
 * the company reads and answers them in its portal.
 */
@Injectable()
export class ProblemReportsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** The passenger's report on a booking of theirs, or null. */
  async ofBooking(userId: string, bookingId: string): Promise<MyProblemReport | null> {
    const [row] = await this.database.db
      .select()
      .from(problemReports)
      .where(and(eq(problemReports.bookingId, bookingId), eq(problemReports.userId, userId)));
    if (!row) return null;
    return this.passengerView(row);
  }

  async create(
    auth: Authenticated,
    bookingId: string,
    input: CreateProblemReportRequest,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<MyProblemReport> {
    const comment = input.comment?.trim() || null;
    if (comment && comment.length > PROBLEM_TEXT_MAX) {
      throw invalid(`Write at most ${PROBLEM_TEXT_MAX} characters`);
    }
    if (input.kind === 'other' && !comment) throw invalid('Tell us what happened');
    const [booking] = await this.database.db
      .select({
        booking: bookings,
        organizationId: trips.organizationId,
        tripDepartedAt: trips.departedAt,
        tripArrivedAt: trips.arrivedAt,
        destinationArrivedAt: tripStopArrivals.arrivedAt,
      })
      .from(bookings)
      .innerJoin(trips, eq(trips.id, bookings.tripId))
      .leftJoin(
        tripStopArrivals,
        and(eq(tripStopArrivals.tripId, trips.id), eq(tripStopArrivals.stopId, bookings.toStopId)),
      )
      .where(and(eq(bookings.id, bookingId), eq(bookings.userId, auth.user.id)));
    if (!booking || booking.booking.status !== 'confirmed') {
      throw new ApiException('NOT_FOUND', 'Booking not found', HttpStatus.NOT_FOUND);
    }
    const { departsAt, arrivesAt } = booking.booking;
    // Keep the reporting window aligned with the actual journey when the operator records it.
    // A late arrival must not shorten the passenger's seven-day window; scheduled times remain
    // the fallback for trips whose departure/arrival events were never recorded.
    const reportStartsAt =
      booking.tripDepartedAt && booking.tripDepartedAt < departsAt
        ? booking.tripDepartedAt
        : departsAt;
    const reportEndsAt = booking.destinationArrivedAt ?? booking.tripArrivedAt ?? arrivesAt;
    if (+reportStartsAt > +now) {
      throw ApiException.conflict('The trip has not departed yet', 'PROBLEM_TOO_EARLY');
    }
    // The exact seven-day boundary remains valid; close only after the full window elapsed.
    if (+reportEndsAt + PROBLEM_WINDOW_DAYS * DAY_MS < +now) {
      throw ApiException.conflict('The time to report has passed', 'PROBLEM_WINDOW_CLOSED');
    }
    const [row] = await this.database.db
      .insert(problemReports)
      .values({
        bookingId,
        tripId: booking.booking.tripId,
        organizationId: booking.organizationId,
        userId: auth.user.id,
        kind: input.kind,
        comment,
      })
      .onConflictDoNothing({ target: problemReports.bookingId })
      .returning();
    if (!row) {
      throw ApiException.conflict('You already reported this booking', 'PROBLEM_ALREADY_REPORTED');
    }
    await this.audit.record({
      action: 'problem_report.created',
      actorUserId: auth.user.id,
      targetType: 'booking',
      targetId: bookingId,
      ip: meta.ip,
      metadata: { organizationId: booking.organizationId, kind: input.kind },
    });
    // After the report is saved, never inside its transaction (ADR-026): the company must learn
    // of it without opening the portal.
    this.notifyCompany(booking.organizationId, bookingId, booking.booking.code, 'new');
    return this.passengerView(row);
  }

  private async responders(organizationId: string): Promise<string[]> {
    const rows = await this.database.db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.organizationId, organizationId),
          inArray(memberships.role, RESPONDER_ROLES),
        ),
      );
    return rows.map((member) => member.userId);
  }

  /** Push and e-mail to the people who answer reports at the company. */
  private notifyCompany(
    organizationId: string,
    bookingId: string,
    bookingCode: string,
    variant: 'new' | 'reminder' | 'followup',
  ): void {
    this.notifications.later(async () => ({
      kind: 'problem_report_received',
      userIds: await this.responders(organizationId),
      app: 'transport',
      email: true,
      text: (messages) => messages.problemReportReceived(bookingCode, variant),
      reference: { key: 'organizationId', id: organizationId },
    }));
  }

  /**
   * Platform support reminds the company of a report still open. At most once per
   * `PROBLEM_REMINDER_GAP_HOURS` after the report or the last reminder, so the company is never
   * flooded; each reminder is in the audit trail.
   */
  async remind(reportId: string, actor: Authenticated, meta: RequestMeta, now = new Date()) {
    const [row] = await this.database.db
      .select({ report: problemReports, bookingCode: bookings.code })
      .from(problemReports)
      .innerJoin(bookings, eq(bookings.id, problemReports.bookingId))
      .where(eq(problemReports.id, reportId));
    if (!row) throw notFound();
    if (row.report.status !== 'open') {
      throw ApiException.conflict('This report was already answered', 'RELOAD_AND_RETRY');
    }
    const [last] = await this.database.db
      .select({ createdAt: auditEvents.createdAt })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.targetType, 'booking'),
          eq(auditEvents.targetId, row.report.bookingId),
          eq(auditEvents.action, 'problem_report.reminded'),
        ),
      )
      .orderBy(desc(auditEvents.createdAt))
      .limit(1);
    const since = last?.createdAt ?? row.report.createdAt;
    if (+now - +since < PROBLEM_REMINDER_GAP_HOURS * HOUR_MS) {
      throw ApiException.conflict('The company was reminded recently', 'PROBLEM_REMINDER_TOO_SOON');
    }
    await this.audit.record({
      action: 'problem_report.reminded',
      actorUserId: actor.user.id,
      targetType: 'booking',
      targetId: row.report.bookingId,
      ip: meta.ip,
      metadata: { organizationId: row.report.organizationId },
    });
    this.notifyCompany(
      row.report.organizationId,
      row.report.bookingId,
      row.bookingCode,
      'reminder',
    );
  }

  /** Read the append-only audit trail for the report's booking. */
  private async historyByBooking(
    bookingIds: string[],
  ): Promise<Map<string, ProblemReportHistoryEntry[]>> {
    if (bookingIds.length === 0) return new Map();
    const events = await this.database.db
      .select({
        bookingId: auditEvents.targetId,
        action: auditEvents.action,
        createdAt: auditEvents.createdAt,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.actorUserId))
      .where(
        and(
          eq(auditEvents.targetType, 'booking'),
          inArray(auditEvents.targetId, bookingIds),
          inArray(auditEvents.action, [
            'problem_report.created',
            'problem_report.resolved',
            'problem_report.followup',
          ]),
        ),
      )
      .orderBy(asc(auditEvents.createdAt));
    const grouped = new Map<string, ProblemReportHistoryEntry[]>();
    for (const event of events) {
      if (!event.bookingId) continue;
      const action =
        event.action === 'problem_report.created'
          ? 'created'
          : event.action === 'problem_report.followup'
            ? 'reopened'
            : 'resolved';
      const entry: ProblemReportHistoryEntry = {
        action,
        actorName: [event.firstName, event.lastName].filter(Boolean).join(' ') || null,
        occurredAt: event.createdAt.toISOString(),
        previousStatus: action === 'created' ? null : action === 'reopened' ? 'resolved' : 'open',
        newStatus: action === 'resolved' ? 'resolved' : 'open',
        details: null,
      };
      const entries = grouped.get(event.bookingId) ?? [];
      entries.push(entry);
      grouped.set(event.bookingId, entries);
    }
    return grouped;
  }

  /** The passenger sees when it happened and the answer, never which staff member acted. */
  private forPassenger(entries: ProblemReportHistoryEntry[]): ProblemReportHistoryEntry[] {
    return entries.map((entry) => ({ ...entry, actorName: null }));
  }

  /** Keep older reports readable if their best-effort audit write was unavailable. */
  private historyForReport(
    report: ProblemReportRow,
    history: Map<string, ProblemReportHistoryEntry[]>,
    thread: ProblemReportMessage[] = [],
  ): ProblemReportHistoryEntry[] {
    const entries = [...(history.get(report.bookingId) ?? [])];
    if (!entries.some((entry) => entry.action === 'created')) {
      entries.unshift({
        action: 'created',
        actorName: null,
        occurredAt: report.createdAt.toISOString(),
        previousStatus: null,
        newStatus: 'open',
        details: null,
      });
    }
    // Each answer on its own entry: the nth company message, or the report's answer for the last.
    const answers = thread.filter((message) => message.fromCompany);
    const resolvedEntries = entries.filter((entry) => entry.action === 'resolved');
    resolvedEntries.forEach((entry, index) => {
      entry.details =
        answers[index]?.body ?? (index === resolvedEntries.length - 1 ? report.resolution : null);
    });
    const resolvedEntry = resolvedEntries[0];
    if (report.status === 'resolved' && !resolvedEntry) {
      entries.push({
        action: 'resolved',
        actorName: null,
        occurredAt: report.resolvedAt?.toISOString() ?? report.createdAt.toISOString(),
        previousStatus: 'open',
        newStatus: 'resolved',
        details: report.resolution,
      });
    }
    return entries.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  }

  /** The thread of reports, oldest first; an answer given before threads existed is added. */
  private async threads(reports: ProblemReportRow[]): Promise<Map<string, ProblemReportMessage[]>> {
    const result = new Map<string, ProblemReportMessage[]>();
    if (reports.length === 0) return result;
    const rows = await this.database.db
      .select()
      .from(problemReportMessages)
      .where(
        inArray(
          problemReportMessages.reportId,
          reports.map((report) => report.id),
        ),
      )
      .orderBy(asc(problemReportMessages.createdAt));
    for (const report of reports) {
      const own: ProblemReportMessage[] = rows
        .filter((row) => row.reportId === report.id)
        .map((row) => ({
          fromCompany: row.fromCompany,
          body: row.body,
          createdAt: row.createdAt.toISOString(),
        }));
      if (report.resolution && !own.some((message) => message.fromCompany)) {
        own.unshift({
          fromCompany: true,
          body: report.resolution,
          createdAt: (report.resolvedAt ?? report.createdAt).toISOString(),
        });
      }
      result.set(report.id, own);
    }
    return result;
  }

  /** Can the passenger write back now? Answered, inside the days, and replies left. */
  private canFollowUp(
    report: ProblemReportRow,
    thread: ProblemReportMessage[],
    now = new Date(),
  ): boolean {
    return (
      report.status === 'resolved' &&
      !!report.resolvedAt &&
      +now - +report.resolvedAt <= PROBLEM_FOLLOWUP_DAYS * DAY_MS &&
      thread.filter((message) => !message.fromCompany).length < PROBLEM_MAX_FOLLOWUPS
    );
  }

  /** What the passenger sees: the report, its thread and the history without staff names. */
  private async passengerView(report: ProblemReportRow): Promise<MyProblemReport> {
    const history = await this.historyByBooking([report.bookingId]);
    const thread = (await this.threads([report])).get(report.id) ?? [];
    return {
      ...mine(report),
      history: this.forPassenger(this.historyForReport(report, history, thread)),
      messages: thread,
      canFollowUp: this.canFollowUp(report, thread),
    };
  }

  /** The company's reports, newest first (open ones by default). */
  async list(access: OrganizationAccess, status: ProblemStatus = 'open'): Promise<ProblemReport[]> {
    const rows = await this.database.db
      .select({
        report: problemReports,
        bookingCode: bookings.code,
        serviceDate: trips.serviceDate,
        tripId: trips.id,
        contactPhone: bookings.contactPhone,
        route: { id: routes.id, name: routes.name },
        driverFirstName: drivers.firstName,
        driverLastName: drivers.lastName,
      })
      .from(problemReports)
      .innerJoin(bookings, eq(bookings.id, problemReports.bookingId))
      .innerJoin(trips, eq(trips.id, problemReports.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .leftJoin(drivers, eq(drivers.id, trips.driverUserId))
      .where(
        and(
          eq(problemReports.organizationId, access.organization.id),
          eq(problemReports.status, status),
        ),
      )
      .orderBy(desc(problemReports.createdAt))
      .limit(200);
    const historyByBooking = await this.historyByBooking(rows.map((row) => row.report.bookingId));
    const threads = await this.threads(rows.map((row) => row.report));
    const tripIds = [...new Set(rows.map((row) => row.tripId))];
    const deviationRows = tripIds.length
      ? await this.database.db
          .select({
            tripId: tripDeviations.tripId,
            startedAt: tripDeviations.startedAt,
            lastSeenAt: tripDeviations.lastSeenAt,
            endedAt: tripDeviations.endedAt,
            maxMeters: tripDeviations.maxMeters,
          })
          .from(tripDeviations)
          .where(inArray(tripDeviations.tripId, tripIds))
          .orderBy(desc(tripDeviations.startedAt))
      : [];
    const deviationsByTrip = summarizeRouteDeviations(deviationRows);
    return rows.map((r) => ({
      ...mine(r.report),
      history: this.historyForReport(r.report, historyByBooking, threads.get(r.report.id)),
      messages: threads.get(r.report.id) ?? [],
      canFollowUp: false,
      bookingCode: r.bookingCode,
      route: r.route,
      serviceDate: r.serviceDate,
      routeDeviation: deviationsByTrip.get(r.tripId) ?? null,
      comment: r.report.comment,
      driverName: [r.driverFirstName, r.driverLastName].filter(Boolean).join(' ') || null,
      contactPhone: r.contactPhone,
    }));
  }

  /** Platform support: cross-company visibility without passenger contact details. */
  async listForPlatform(status: ProblemStatus = 'open'): Promise<PlatformProblemReport[]> {
    const rows = await this.database.db
      .select({
        report: problemReports,
        bookingCode: bookings.code,
        serviceDate: trips.serviceDate,
        tripId: trips.id,
        tripStatus: {
          status: trips.status,
          departedAt: trips.departedAt,
          arrivedAt: trips.arrivedAt,
          cancellationReason: trips.cancellationReason,
          delayMinutes: trips.delayMinutes,
          delayReason: trips.delayReason,
          delayedAt: trips.delayedAt,
        },
        route: { id: routes.id, name: routes.name },
        vehicle: { id: vehicles.id, plate: vehicles.plate, label: vehicles.label },
        driverFirstName: drivers.firstName,
        driverLastName: drivers.lastName,
        organization: {
          id: organizations.id,
          legalName: organizations.legalName,
          tradeName: organizations.tradeName,
        },
      })
      .from(problemReports)
      .innerJoin(bookings, eq(bookings.id, problemReports.bookingId))
      .innerJoin(trips, eq(trips.id, problemReports.tripId))
      .innerJoin(routes, eq(routes.id, trips.routeId))
      .innerJoin(organizations, eq(organizations.id, problemReports.organizationId))
      .leftJoin(drivers, eq(drivers.id, trips.driverUserId))
      .leftJoin(vehicles, eq(vehicles.id, trips.vehicleId))
      .where(eq(problemReports.status, status))
      .orderBy(desc(problemReports.createdAt))
      .limit(200);
    const historyByBooking = await this.historyByBooking(rows.map((row) => row.report.bookingId));
    const threads = await this.threads(rows.map((row) => row.report));
    const tripIds = [...new Set(rows.map((row) => row.tripId))];
    const deviationRows = tripIds.length
      ? await this.database.db
          .select({
            tripId: tripDeviations.tripId,
            startedAt: tripDeviations.startedAt,
            lastSeenAt: tripDeviations.lastSeenAt,
            endedAt: tripDeviations.endedAt,
            maxMeters: tripDeviations.maxMeters,
          })
          .from(tripDeviations)
          .where(inArray(tripDeviations.tripId, tripIds))
          .orderBy(desc(tripDeviations.startedAt))
      : [];
    const deviationsByTrip = summarizeRouteDeviations(deviationRows);
    return rows.map((r) => ({
      ...mine(r.report),
      history: this.historyForReport(r.report, historyByBooking, threads.get(r.report.id)),
      messages: threads.get(r.report.id) ?? [],
      canFollowUp: false,
      bookingCode: r.bookingCode,
      route: r.route,
      serviceDate: r.serviceDate,
      tripId: r.tripId,
      routeDeviation: deviationsByTrip.get(r.tripId) ?? null,
      tripStatus: {
        status: r.tripStatus.status,
        departedAt: r.tripStatus.departedAt?.toISOString() ?? null,
        arrivedAt: r.tripStatus.arrivedAt?.toISOString() ?? null,
        cancellationReason: r.tripStatus.cancellationReason,
        delayMinutes: r.tripStatus.delayMinutes,
        delayReason: r.tripStatus.delayReason,
        delayedAt: r.tripStatus.delayedAt?.toISOString() ?? null,
      },
      comment: r.report.comment,
      driverName: [r.driverFirstName, r.driverLastName].filter(Boolean).join(' ') || null,
      vehicle: r.vehicle?.id
        ? { id: r.vehicle.id, plate: r.vehicle.plate, label: r.vehicle.label }
        : null,
      organization: {
        id: r.organization.id,
        name: r.organization.tradeName ?? r.organization.legalName,
      },
    }));
  }

  /**
   * The passenger writes back to the company's answer (ADR-345): the report is pending again and
   * the company is told. A few replies, within a few days of the answer.
   */
  async followUp(
    auth: Authenticated,
    bookingId: string,
    input: CreateProblemFollowUpRequest,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<MyProblemReport> {
    const body = input.body.trim();
    if (body.length < 3 || body.length > PROBLEM_TEXT_MAX) {
      throw invalid(`Write 3 to ${PROBLEM_TEXT_MAX} characters`);
    }
    const [report] = await this.database.db
      .select()
      .from(problemReports)
      .where(and(eq(problemReports.bookingId, bookingId), eq(problemReports.userId, auth.user.id)));
    if (!report) throw notFound();
    if (report.status !== 'resolved' || !report.resolvedAt) {
      throw ApiException.conflict('The company has not answered yet', 'RELOAD_AND_RETRY');
    }
    if (+now - +report.resolvedAt > PROBLEM_FOLLOWUP_DAYS * DAY_MS) {
      throw ApiException.conflict('The time to answer has passed', 'PROBLEM_FOLLOWUP_CLOSED');
    }
    const [sent] = await this.database.db
      .select({ total: count() })
      .from(problemReportMessages)
      .where(
        and(
          eq(problemReportMessages.reportId, report.id),
          eq(problemReportMessages.fromCompany, false),
        ),
      );
    if ((sent?.total ?? 0) >= PROBLEM_MAX_FOLLOWUPS) {
      throw ApiException.conflict('Too many replies', 'PROBLEM_FOLLOWUP_LIMIT');
    }
    // Reopen only the answered report: a second tap meanwhile loses the race and is refused.
    const reopened = await this.database.db.transaction(async (tx) => {
      const [row] = await tx
        .update(problemReports)
        .set({ status: 'open', resolvedAt: null })
        .where(and(eq(problemReports.id, report.id), eq(problemReports.status, 'resolved')))
        .returning();
      if (!row) return null;
      await tx.insert(problemReportMessages).values({
        reportId: report.id,
        fromCompany: false,
        authorUserId: auth.user.id,
        body,
      });
      return row;
    });
    if (!reopened) {
      throw ApiException.conflict('The report changed meanwhile', 'RELOAD_AND_RETRY');
    }
    await this.audit.record({
      action: 'problem_report.followup',
      actorUserId: auth.user.id,
      targetType: 'booking',
      targetId: bookingId,
      ip: meta.ip,
      metadata: { organizationId: report.organizationId },
    });
    this.notifications.later(async () => {
      const booking = await this.notifications.booking(bookingId);
      return {
        kind: 'problem_report_received',
        userIds: await this.responders(report.organizationId),
        app: 'transport',
        email: true,
        text: (messages) => messages.problemReportReceived(booking.code, 'followup'),
        reference: { key: 'organizationId', id: report.organizationId },
      };
    });
    return this.passengerView(reopened);
  }

  /** The company answers and closes a report. */
  async resolve(
    access: OrganizationAccess,
    reportId: string,
    input: ResolveProblemReportRequest,
    actor: Authenticated,
    meta: RequestMeta,
  ): Promise<MyProblemReport> {
    const resolution = input.resolution.trim();
    if (resolution.length < 3 || resolution.length > PROBLEM_TEXT_MAX) {
      throw invalid(`Answer in 3 to ${PROBLEM_TEXT_MAX} characters`);
    }
    const [existing] = await this.database.db
      .select({ id: problemReports.id, status: problemReports.status })
      .from(problemReports)
      .where(
        and(
          eq(problemReports.id, reportId),
          eq(problemReports.organizationId, access.organization.id),
        ),
      );
    if (!existing) throw notFound();
    if (existing.status === 'resolved') {
      throw ApiException.conflict('This report was already answered', 'RELOAD_AND_RETRY');
    }
    const [row] = await this.database.db.transaction(async (tx) => {
      const updated = await tx
        .update(problemReports)
        .set({
          status: 'resolved',
          resolution,
          resolvedByUserId: actor.user.id,
          resolvedAt: new Date(),
        })
        .where(and(eq(problemReports.id, reportId), eq(problemReports.status, 'open')))
        .returning();
      if (updated[0]) {
        await tx.insert(problemReportMessages).values({
          reportId,
          fromCompany: true,
          authorUserId: actor.user.id,
          body: resolution,
        });
      }
      return updated;
    });
    if (!row) {
      throw ApiException.conflict('This report was already answered', 'RELOAD_AND_RETRY');
    }
    await this.audit.record({
      action: 'problem_report.resolved',
      actorUserId: actor.user.id,
      targetType: 'booking',
      targetId: row.bookingId,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id },
    });
    this.notifications.later(async () => {
      const booking = await this.notifications.booking(row.bookingId);
      return {
        kind: 'problem_report_answered',
        userIds: [booking.userId],
        text: (messages) => messages.problemReportAnswered(booking.code),
        app: 'passenger',
        email: true,
        reference: { key: 'bookingId', id: row.bookingId },
      };
    });
    return this.passengerView(row);
  }
}
