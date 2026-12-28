import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Sse,
  type MessageEvent,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { BookingEventsService } from './booking-events.service.js';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OfflineIncidentsService } from './offline-incidents.service.js';
import { HistoryPageQuery } from '../../common/pagination.dto.js';
import type {
  AdminBookingLookup,
  BoardingIssue,
  OfflineBoardingOutcome,
  OfflineBoardingIncident,
  OfflineTicketList,
  Booking,
  CancellationQuote,
  ConnectionAlternatives,
  TicketValidation,
  ValidateTicketRequest,
  TripAvailability,
  SeatPickResult,
  TripManifest,
  WalkIn,
  TripSummary,
  BookWeekResult,
  MyProblemReport,
  ProblemReport,
  PlatformProblemReport,
  CashEligibility,
} from '@vtp/shared-types';
import { AuthThrottle, CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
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
  CreateProblemFollowUpDto,
  CreateProblemReportDto,
  ProblemReportsQueryDto,
  ResolveProblemReportDto,
  ReviewOfflineBoardingIncidentDto,
  CreateBookingDto,
  OfflineBoardingsDto,
  SeatPickDto,
  SetBookingBillingDto,
  TripQueryDto,
  TripsDateQueryDto,
  ValidateTicketDto,
  EmailTicketsDto,
  LookupBookingDto,
  RecordWalkInDto,
  VoidWalkInDto,
} from './bookings.dto.js';
import { ConnectionsService } from './connections.service.js';
import { BookingSharingService } from './booking-sharing.service.js';
import { BookingsService } from './bookings.service.js';
import { WalkInsService } from './walk-ins.service.js';
import { ProblemReportsService } from './problem-reports.service.js';
import { SeatPicksService } from './seat-picks.service.js';
import { TicketsService } from './tickets.service.js';
import { TripsService } from './trips.service.js';

@ApiTags('bookings')
@Controller({ version: '1' })
export class BookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly trips: TripsService,
    private readonly problems: ProblemReportsService,
    private readonly sharing: BookingSharingService,
    private readonly picks: SeatPicksService,
    private readonly connections: ConnectionsService,
    private readonly events: BookingEventsService,
  ) {}

  /**
   * Public (ADR-168): a booking by its code and a passenger's ID number, to see its tickets from
   * another browser or phone. Strictly rate limited; any mistake answers 404.
   */
  @Public()
  @AuthThrottle()
  @HttpCode(200)
  @Post('bookings/lookup')
  lookup(@Body() body: LookupBookingDto, @ReqMeta() meta: RequestMeta): Promise<Booking> {
    return this.sharing.lookup(body, meta);
  }

  /** E-mails the tickets' link of a paid booking (guests included). */
  @ApiBearerAuth()
  @AuthThrottle()
  @HttpCode(204)
  @Post('me/bookings/:bookingId/email')
  async emailTickets(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() body: EmailTicketsDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.sharing.emailTickets(auth.user.id, bookingId, body, meta);
  }

  /**
   * Public (ADR-175): reserves the seats the person picked for a few minutes while they fill in
   * the form. Guests have no account yet, so the client sends a random `holder` token.
   */
  @Public()
  @AuthThrottle()
  @HttpCode(200)
  @Put('trips/seat-picks')
  pickSeats(@Body() body: SeatPickDto, @ReqMeta() meta: RequestMeta): Promise<SeatPickResult> {
    return this.picks.pick(body, meta);
  }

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

  /** The passenger writes back to the company's answer (ADR-345): the report is pending again. */
  @ApiBearerAuth()
  @Post('me/bookings/:bookingId/problem-report/messages')
  followUpProblem(
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body() body: CreateProblemFollowUpDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MyProblemReport> {
    return this.problems.followUp(auth, bookingId, body, meta);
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

  /**
   * Server-sent events for one of the passenger's bookings (ADR-303): `ready` on opening, then
   * `changed` when the booking, its payment, its trip or the car's position may differ; `ping` keeps
   * the connection alive. The app answers by asking for the booking; nothing private is sent.
   */
  @ApiBearerAuth()
  @Sse('me/bookings/:bookingId/stream')
  @Header('Cache-Control', 'no-cache, no-transform')
  @Header('X-Accel-Buffering', 'no')
  @Header('Content-Encoding', 'identity')
  async stream(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<Observable<MessageEvent>> {
    return this.events.bookingStream(
      bookingId,
      await this.bookings.tripIdOfMine(auth.user.id, bookingId),
    );
  }

  @ApiBearerAuth()
  @Get('me/bookings/:bookingId')
  one(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<Booking> {
    return this.bookings.getMine(auth.user.id, bookingId);
  }

  /** Other departures to finish a journey whose first leg is late (ADR-201). */
  @ApiBearerAuth()
  @Get('me/bookings/:bookingId/connection-alternatives')
  connectionAlternatives(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<ConnectionAlternatives> {
    return this.connections.alternatives(auth.user.id, bookingId);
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
  @Get('me/cash-reservation')
  cashReservation(@CurrentAuth() auth: Authenticated): Promise<CashEligibility> {
    return this.bookings.cashEligibility(auth);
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
  constructor(
    private readonly bookings: BookingsService,
    private readonly walkIns: WalkInsService,
  ) {}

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

  /** The dispatcher writes down someone who boards with no booking (ADR-319). */
  @Post(':tripId/walk-ins')
  @RequireOrganizationAccess('operations.dispatch')
  recordWalkIn(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: RecordWalkInDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<WalkIn> {
    return this.walkIns.record(access.organization.id, tripId, body, auth, meta);
  }

  @Post(':tripId/walk-ins/:walkInId/void')
  @HttpCode(200)
  @RequireOrganizationAccess('operations.dispatch')
  voidWalkIn(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('walkInId', ParseUUIDPipe) walkInId: string,
    @Body() body: VoidWalkInDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<WalkIn> {
    return this.walkIns.void(access.organization.id, tripId, walkInId, body.reason, auth, meta);
  }
}

/** The counter prints a paid booking's tickets on a thermal printer (ADR-266). */
@ApiTags('bookings')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/bookings', version: '1' })
export class OrganizationBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post(':code/print')
  @HttpCode(200)
  @RequireOrganizationAccess('bookings.view')
  print(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('code') code: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Booking> {
    return this.bookings.forCounter(access.organization.id, code, auth, meta);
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

/** Platform support: read-only cross-company queue of passenger problem reports. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('bookings.search')
@Controller({ path: 'admin/problem-reports', version: '1' })
export class AdminProblemReportsController {
  constructor(private readonly problems: ProblemReportsService) {}

  @Get()
  list(@Query() query: ProblemReportsQueryDto): Promise<PlatformProblemReport[]> {
    return this.problems.listForPlatform(query.status);
  }

  /** "Recordar a la empresa": push and e-mail to whoever answers; once per 24 h per report. */
  @Post(':reportId/remind')
  @RequirePlatformPermission('support.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  remind(
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.problems.remind(reportId, auth, meta);
  }
}

/** Platform staff: review offline boardings rejected after a trip reassignment. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('tickets.offline-review')
@Controller({ path: 'admin/offline-boarding-incidents', version: '1' })
export class AdminOfflineBoardingIncidentsController {
  constructor(private readonly incidents: OfflineIncidentsService) {}

  @Get()
  list(): Promise<OfflineBoardingIncident[]> {
    return this.incidents.list();
  }

  @Post(':incidentId/review')
  @HttpCode(HttpStatus.OK)
  review(
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
    @Body() body: ReviewOfflineBoardingIncidentDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ recorded: true }> {
    return this.incidents.review(incidentId, body, auth, meta);
  }
}
