import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { and, desc, eq } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service.js';
import { ApiException } from '../../common/errors/api.exception.js';
import { auditEvents } from '../audit/audit.schema.js';
import { users } from '../identity/identity.schema.js';
import { HistoryPageQuery } from '../../common/pagination.dto.js';
import type {
  AdminBookingLookup,
  BoardingIssue,
  OfflineBoardingOutcome,
  type OfflineBoardingIncident,
  OfflineTicketList,
  Booking,
  CancellationQuote,
  TicketValidation,
  ValidateTicketRequest,
  TripAvailability,
  TripManifest,
  TripSummary,
  BookWeekResult,
  MyProblemReport,
  ProblemReport,
} from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import {
  BoardingIssuesQueryDto,
  BookWeekDto,
  CreateProblemReportDto,
  ProblemReportsQueryDto,
  ResolveProblemReportDto,
  ReviewOfflineBoardingIncidentDto,
  CreateBookingDto,
  OfflineBoardingsDto,
  SetBookingBillingDto,
  TripQueryDto,
  TripsDateQueryDto,
  ValidateTicketDto,
} from './bookings.dto.js';
import { BookingsService } from './bookings.service.js';
import { ProblemReportsService } from './problem-reports.service.js';
import { TicketsService } from './tickets.service.js';
import { TripsService } from './trips.service.js';

@ApiTags('bookings')
@Controller({ version: '1' })
export class BookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly trips: TripsService,
    private readonly problems: ProblemReportsService,
  ) {}

  /** Public: seat map, taken seats and price of one departure between two stops. */
  @Public()
  @Get('trips/availability')
  availability(@Query() query: TripQueryDto): Promise<TripAvailability> {
    return this.trips.availability(query.scheduleId, query.serviceDate, query.from, query.to);
  }

  /** The passenger's problem report on a booking (ADR-059), or null. */
  @ApiBearerAuth()
  @Get('me/bookings/:bookingId/problem-report')
  async problem(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @CurrentAuth() auth: Authenticated,
  ): Promise<MyProblemReport | null> {
    return (await this.problems.ofBooking(auth.user.id, bookingId)) ?? null;
  }

  /** "Reportar un problema" (ADR-059): from the departure, up to 7 days after the trip. */
  @ApiBearerAuth()
  @Post('me/bookings/:bookingId/problem-report')
  reportProblem(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() body: CreateProblemReportDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MyProblemReport> {
    return this.problems.create(auth, bookingId, body, meta);
  }

  /** "Abono semanal" (ADR-057): Monday to Friday of a week, paid with the trip pack. */
  @ApiBearerAuth()
  @Post('me/trip-packs/:packId/week')
  bookWeek(
    @Param('packId', ParseUUIDPipe) packId: string,
    @Body() body: BookWeekDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<BookWeekResult> {
    return this.bookings.bookWeek(auth, packId, body, meta);
  }

  /** Holds the seats while the passenger pays. */
  @ApiBearerAuth()
  @Post('bookings')
  create(
    @Body() body: CreateBookingDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Booking> {
    return this.bookings.create(auth, body, meta);
  }

  @ApiBearerAuth()
  @Get('me/bookings')
  mine(@CurrentAuth() auth: Authenticated, @Query() page: HistoryPageQuery): Promise<Booking[]> {
    return this.bookings.listMine(auth.user.id, page);
  }

  @ApiBearerAuth()
  @Get('me/bookings/:bookingId')
  one(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<Booking> {
    return this.bookings.getMine(auth.user.id, bookingId);
  }

  @ApiBearerAuth()
  @Get('me/bookings/:bookingId/cancellation')
  cancellation(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<CancellationQuote> {
    return this.bookings.cancellationQuote(auth.user.id, bookingId);
  }

  @ApiBearerAuth()
  @Put('me/bookings/:bookingId/billing')
  billing(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() body: SetBookingBillingDto,
  ): Promise<Booking> {
    return this.bookings.setBilling(auth.user.id, bookingId, body.billing);
  }

  @ApiBearerAuth()
  @Post('me/bookings/:bookingId/pay-on-boarding')
  @HttpCode(HttpStatus.OK)
  payOnBoarding(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Booking> {
    return this.bookings.reserveForCash(auth, bookingId, meta);
  }

  @ApiBearerAuth()
  @Post('me/bookings/:bookingId/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Booking> {
    return this.bookings.cancelMine(auth, bookingId, meta);
  }
}

/** Platform staff: find a booking by the code a passenger sends to support. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('bookings.search')
@Controller({ path: 'admin/bookings', version: '1' })
export class AdminBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('by-code/:code')
  byCode(
    @Param('code') code: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminBookingLookup> {
    return this.bookings.findByCode(code, auth, meta);
  }
}

/** Operators: trips with bookings and the passenger list for boarding. */
@ApiTags('bookings')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/trips', version: '1' })
export class OrganizationTripsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  @RequireOrganizationAccess('bookings.view')
  list(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: TripsDateQueryDto,
  ): Promise<TripSummary[]> {
    return this.bookings.tripsOn(access.organization.id, query.date);
  }

  @Get(':tripId/manifest')
  @RequireOrganizationAccess('bookings.view')
  manifest(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ): Promise<TripManifest> {
    return this.bookings.manifest(access.organization.id, tripId);
  }
}

/** Inspectors scan tickets at boarding. */
@ApiTags('bookings')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/tickets', version: '1' })
export class OrganizationTicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Post('validate')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationAccess('tickets.validate')
  validate(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: ValidateTicketDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TicketValidation> {
    return this.tickets.validate(access, body as ValidateTicketRequest, auth, meta);
  }

  /** The tickets the driver's phone keeps to check them without signal (ADR-049). */
  @Get('offline')
  @RequireOrganizationAccess('tickets.validate')
  offline(@CurrentOrganization() access: OrganizationAccess): Promise<OfflineTicketList> {
    return this.tickets.offlineList(access);
  }

  /** Boardings checked without signal, sent when the signal is back. */
  @Post('offline-boardings')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationAccess('tickets.validate')
  offlineBoardings(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: OfflineBoardingsDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OfflineBoardingOutcome[]> {
    return this.tickets.offlineBoardings(access, body, auth, meta);
  }

  /** Tickets used twice, or with a cancelled booking, found when those boardings arrived. */
  @Get('boarding-issues')
  @RequireOrganizationAccess('bookings.view')
  boardingIssues(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: BoardingIssuesQueryDto,
  ): Promise<BoardingIssue[]> {
    return this.tickets.boardingIssues(access, query.date);
  }
}

/** The company reads and answers its passengers' problem reports (ADR-059). */
@ApiTags('problem-reports')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/problem-reports', version: '1' })
export class OrganizationProblemReportsController {
  constructor(private readonly problems: ProblemReportsService) {}

  @Get()
  @RequireOrganizationAccess('bookings.view')
  list(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: ProblemReportsQueryDto,
  ): Promise<ProblemReport[]> {
    return this.problems.list(access, query.status);
  }

  @Post(':reportId/resolve')
  @RequireOrganizationAccess('operations.dispatch')
  @HttpCode(HttpStatus.OK)
  resolve(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body() body: ResolveProblemReportDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MyProblemReport> {
    return this.problems.resolve(access, reportId, body, auth, meta);
  }
}


/** Platform staff: review offline boardings rejected after a trip reassignment. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('tickets.offline-review')
@Controller({ path: 'admin/offline-boarding-incidents', version: '1' })
export class AdminOfflineBoardingIncidentsController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  async list(): Promise<OfflineBoardingIncident[]> {
    const rows = await this.database.db
      .select({
        event: auditEvents,
        formerDriver: { firstName: users.firstName, lastName: users.lastName },
      })
      .from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.actorUserId))
      .where(eq(auditEvents.action, 'ticket.offline_rejected_reassigned'))
      .orderBy(desc(auditEvents.createdAt))
      .limit(200);
    const decisions = await this.database.db
      .select({ event: auditEvents, reviewer: { firstName: users.firstName, lastName: users.lastName } })
      .from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.actorUserId))
      .where(eq(auditEvents.action, 'ticket.offline_reassignment_reviewed'))
      .orderBy(desc(auditEvents.createdAt))
      .limit(1000);
    const latest = new Map<string, (typeof decisions)[number]>();
    for (const decision of decisions) {
      const incidentId = String(decision.event.metadata?.incidentId ?? '');
      if (incidentId && !latest.has(incidentId)) latest.set(incidentId, decision);
    }
    return rows.flatMap(({ event, formerDriver }) => {
      const metadata = event.metadata ?? {};
      const tripId = String(metadata.tripId ?? '');
      const passengerId = String(metadata.passengerId ?? '');
      const organizationId = String(metadata.organizationId ?? '');
      const assignedDriverUserId = String(metadata.assignedDriverUserId ?? '');
      const attemptedBoardedAt = String(metadata.attemptedBoardedAt ?? '');
      if (!tripId || !passengerId || !organizationId || !assignedDriverUserId || !attemptedBoardedAt) return [];
      const review = latest.get(event.id);
      const reviewMetadata = review?.event.metadata ?? {};
      return [{
        id: event.id,
        createdAt: event.createdAt.toISOString(),
        organizationId,
        tripId,
        passengerId,
        assignedDriverUserId,
        attemptedBoardedAt,
        formerDriverName: [formerDriver?.firstName, formerDriver?.lastName].filter(Boolean).join(' ') || null,
        decision: review ? String(reviewMetadata.decision) as OfflineBoardingIncident['decision'] : null,
        notes: review ? String(reviewMetadata.notes ?? '') || null : null,
        reviewedAt: review?.event.createdAt.toISOString() ?? null,
        reviewerName: review ? [review.reviewer?.firstName, review.reviewer?.lastName].filter(Boolean).join(' ') || null : null,
      }];
    });
  }

  @Post(':incidentId/review')
  @HttpCode(HttpStatus.OK)
  async review(
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
    @Body() body: ReviewOfflineBoardingIncidentDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ recorded: true }> {
    const [incident] = await this.database.db
      .select({ id: auditEvents.id })
      .from(auditEvents)
      .where(and(eq(auditEvents.id, incidentId), eq(auditEvents.action, 'ticket.offline_rejected_reassigned')))
      .limit(1);
    if (!incident) throw new ApiException('NOT_FOUND', 'Incident not found', HttpStatus.NOT_FOUND);
    await this.database.db.insert(auditEvents).values({
      action: 'ticket.offline_reassignment_reviewed',
      actorUserId: auth.user.id,
      targetType: 'audit_event',
      targetId: incidentId,
      ip: meta.ip,
      metadata: { incidentId, decision: body.decision, notes: body.notes },
    });
    return { recorded: true };
  }
}
