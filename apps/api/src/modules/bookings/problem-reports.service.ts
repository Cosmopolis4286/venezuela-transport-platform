import { HttpStatus, Injectable } from '@nestjs/common';
import {
  PROBLEM_TEXT_MAX,
  PROBLEM_WINDOW_DAYS,
  type CreateProblemReportRequest,
  type MyProblemReport,
  type ProblemReport,
  type PlatformProblemReport,
  type ProblemStatus,
  type ResolveProblemReportRequest,
} from '@vtp/shared-types';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { ApiException } from '../../common/errors/api.exception.js';
import { DatabaseService } from '../../database/database.service.js';
import { AuditService } from '../audit/audit.service.js';
import { drivers } from './bookings.service.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { routes } from '../network/network.schema.js';
import { organizations } from '../organizations/organizations.schema.js';
import { vehicles } from '../fleet/fleet.schema.js';
import type { OrganizationAccess } from '../organizations/organization-access.js';
import {
  bookings,
  problemReports,
  tripDeviations,
  tripStopArrivals,
  trips,
  type ProblemReportRow,
} from './bookings.schema.js';
import { summarizeRouteDeviations } from './route-deviation-summary.js';

const DAY_MS = 24 * 3_600_000;

const notFound = () => new ApiException('NOT_FOUND', 'Report not found', HttpStatus.NOT_FOUND);
const invalid = (message: string) =>
  new ApiException('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);

const mine = (row: ProblemReportRow): MyProblemReport => ({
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
  ) {}

  /** The passenger's report on a booking of theirs, or null. */
  async ofBooking(userId: string, bookingId: string): Promise<MyProblemReport | null> {
    const [row] = await this.database.db
      .select()
      .from(problemReports)
      .where(and(eq(problemReports.bookingId, bookingId), eq(problemReports.userId, userId)));
    return row ? mine(row) : null;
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
    return mine(row);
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
    const [row] = await this.database.db
      .update(problemReports)
      .set({
        status: 'resolved',
        resolution,
        resolvedByUserId: actor.user.id,
        resolvedAt: new Date(),
      })
      .where(eq(problemReports.id, reportId))
      .returning();
    await this.audit.record({
      action: 'problem_report.resolved',
      actorUserId: actor.user.id,
      targetType: 'booking',
      targetId: row!.bookingId,
      ip: meta.ip,
      metadata: { organizationId: access.organization.id },
    });
    return mine(row!);
  }
}
