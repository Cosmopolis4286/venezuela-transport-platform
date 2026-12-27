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
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Observable } from 'rxjs';
import { HistoryPageQuery } from '../../common/pagination.dto.js';
import type {
  LowFareRide,
  LowFareSettings,
  AvailabilityMapSetting,
  TerminalAvailability,
  AssistedTaxiRide,
  PublicTaxiRide,
  OnDemandFare,
  StretchOption,
  DriverAnnouncements,
  DriverTaxiBoard,
  OperatorTaxiRide,
  DriverSuspension,
  PendingRideFee,
  SafetyIncident,
  ShareTaxiRideResponse,
  StopSummary,
  TaxiDispatchBoard,
  TaxiRide,
  TaxiTerminal,
} from '@vtp/shared-types';
import { ReviewDto } from '../reviews/reviews.dto.js';
import { AuthThrottle, CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import {
  AcceptTaxiRideDto,
  CreateAnnouncementDto,
  AssistedTaxiDto,
  DriverAvailabilityDto,
  DriverLocationDto,
  RateTaxiRideDto,
  CompleteTaxiRideDto,
  PickUpTaxiRideDto,
  AssignTaxiRideDto,
  ReplaceTaxiTerminalsDto,
  RequestTaxiDto,
  ReplaceOnDemandFaresDto,
  LiftDriverSuspensionDto,
  ResolveSafetyIncidentDto,
  StretchOptionsQueryDto,
  AvailabilityMapDto,
  LowFareSettingsDto,
} from './taxi.dto.js';
import { DriverQualityService } from './driver-quality.service.js';
import { LowFaresService } from './low-fares.service.js';
import { TaxiEventsService } from './taxi-events.service.js';
import { TaxiService } from './taxi.service.js';

/** Passengers ask for a taxi at a terminal and follow it. */
@ApiTags('taxi')
@Controller({ version: '1' })
export class TaxiController {
  constructor(
    private readonly taxi: TaxiService,
    private readonly events: TaxiEventsService,
  ) {}

  /** Public: per vehicle, the lines that ride a stretch on demand and their fares. */
  @Public()
  @Get('taxi/stretch-options')
  stretchOptions(@Query() query: StretchOptionsQueryDto): Promise<StretchOption[]> {
    return this.taxi.stretchOptions(query.from, query.to);
  }

  @Public()
  @Get('taxi/terminals')
  terminals(): Promise<TaxiTerminal[]> {
    return this.taxi.terminals();
  }

  /**
   * Public: how many taxis and motorcycle taxis are available near a terminal, with the privacy
   * limits of ADR-063 (rounded points, none at night or with few drivers). Cached 15 seconds.
   */
  @Public()
  @Get('taxi/terminals/:stopId/availability')
  @Header('Cache-Control', 'public, max-age=15')
  availability(@Param('stopId', ParseUUIDPipe) stopId: string): Promise<TerminalAvailability> {
    return this.taxi.availability(stopId);
  }

  @ApiBearerAuth()
  @Post('me/taxi-rides')
  request(
    @CurrentAuth() auth: Authenticated,
    @Body() body: RequestTaxiDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TaxiRide> {
    return this.taxi.request(auth, body, meta);
  }

  @ApiBearerAuth()
  @Get('me/taxi-rides')
  mine(@CurrentAuth() auth: Authenticated, @Query() page: HistoryPageQuery): Promise<TaxiRide[]> {
    return this.taxi.listMine(auth.user.id, page);
  }

  /** Late-cancellation fees still owed: the next driver collects them with the fare. */
  @ApiBearerAuth()
  @Get('me/taxi-fees')
  fees(@CurrentAuth() auth: Authenticated): Promise<PendingRideFee[]> {
    return this.taxi.pendingFees(auth.user.id);
  }

  @ApiBearerAuth()
  @Get('me/taxi-rides/:rideId')
  one(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
  ): Promise<TaxiRide> {
    return this.taxi.getMine(auth.user.id, rideId);
  }

  /**
   * Server-sent events for a ride the passenger follows (ADR-298): `ready` on connecting, then
   * `changed` whenever the ride or the driver who takes it changes, and `ping` to keep the
   * connection alive. The app answers `changed` by asking for the ride; nothing private is sent.
   */
  @ApiBearerAuth()
  @Sse('me/taxi-rides/:rideId/stream')
  @Header('Cache-Control', 'no-cache, no-transform')
  @Header('X-Accel-Buffering', 'no')
  @Header('Content-Encoding', 'identity')
  async rideStream(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
  ): Promise<Observable<MessageEvent>> {
    return this.events.rideStream(rideId, await this.taxi.driverOfMine(auth.user.id, rideId));
  }

  @ApiBearerAuth()
  @Post('me/taxi-rides/:rideId/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TaxiRide> {
    return this.taxi.cancelMine(auth, rideId, meta);
  }

  @ApiBearerAuth()
  @Post('me/taxi-rides/:rideId/rate')
  @HttpCode(HttpStatus.OK)
  rate(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @Body() body: RateTaxiRideDto,
  ): Promise<TaxiRide> {
    return this.taxi.rateMine(auth.user.id, rideId, body);
  }

  /** A read-only link to the open ride, for people the passenger trusts (ADR-043). */
  @ApiBearerAuth()
  @Post('me/taxi-rides/:rideId/share')
  @HttpCode(HttpStatus.OK)
  share(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
  ): Promise<ShareTaxiRideResponse> {
    return this.taxi.share(auth.user.id, rideId);
  }

  /** "Estoy bien": answers the safety check-in of a ride that has run long (ADR-230). */
  @ApiBearerAuth()
  @Post('me/taxi-rides/:rideId/checkin')
  @HttpCode(HttpStatus.OK)
  checkin(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
  ): Promise<TaxiRide> {
    return this.taxi.checkin(auth.user.id, rideId);
  }

  /** The passenger's emergency button during the ride: the platform team is told at once. */
  @ApiBearerAuth()
  @Post('me/taxi-rides/:rideId/sos')
  @HttpCode(HttpStatus.OK)
  sos(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SafetyIncident> {
    return this.taxi.sos(auth, rideId, 'passenger', meta);
  }
}

/** A ride shared by its passenger (ADR-043): read-only, no account, the token is the secret. */
@ApiTags('taxi')
@Controller({ path: 'taxi/shared/:token', version: '1' })
export class TaxiSharedController {
  constructor(private readonly taxi: TaxiService) {}

  @Public()
  @Get()
  view(@Param('token') token: string): Promise<PublicTaxiRide> {
    return this.taxi.shared(token);
  }
}

/** Platform staff: emergency alerts sent from rides (ADR-043). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('safety.manage')
@Controller({ path: 'admin/safety-incidents', version: '1' })
export class AdminSafetyController {
  constructor(private readonly taxi: TaxiService) {}

  @Get()
  list(): Promise<SafetyIncident[]> {
    return this.taxi.incidents();
  }

  @Post(':incidentId/claim')
  @HttpCode(HttpStatus.OK)
  claim(
    @CurrentAuth() auth: Authenticated,
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SafetyIncident> {
    return this.taxi.claimIncident(auth, incidentId, meta);
  }

  @Post(':incidentId/resolve')
  @HttpCode(HttpStatus.OK)
  resolve(
    @CurrentAuth() auth: Authenticated,
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
    @Body() body: ResolveSafetyIncidentDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SafetyIncident> {
    return this.taxi.resolveIncident(auth, incidentId, body, meta);
  }
}

/** Platform staff ask for taxis for people who write on WhatsApp (ADR-037). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('taxi.assist')
@Controller({ path: 'admin/taxi-rides', version: '1' })
export class AdminTaxiController {
  constructor(private readonly taxi: TaxiService) {}

  @Post()
  request(
    @Body() body: AssistedTaxiDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AssistedTaxiRide> {
    return this.taxi.assistedRequest(auth, body, meta);
  }

  @Get()
  list(): Promise<AssistedTaxiRide[]> {
    return this.taxi.assistedList();
  }
}

/** The tracking link sent on WhatsApp: no account, the token is the secret. */
@ApiTags('taxi')
@Controller({ path: 'taxi/track/:token', version: '1' })
export class TaxiTrackingController {
  constructor(private readonly taxi: TaxiService) {}

  // Only the global rate limit: the page refreshes itself every 15 s while the ride is open, and
  // the token (144 random bits) cannot be guessed. Cancel and rate get the stricter one.
  @Public()
  @Get()
  view(@Param('token') token: string): Promise<PublicTaxiRide> {
    return this.taxi.tracking(token);
  }

  @Public()
  @AuthThrottle()
  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@Param('token') token: string, @ReqMeta() meta: RequestMeta): Promise<PublicTaxiRide> {
    return this.taxi.trackingCancel(token, meta);
  }

  @Public()
  @AuthThrottle()
  @Post('rate')
  @HttpCode(HttpStatus.OK)
  rate(@Param('token') token: string, @Body() body: RateTaxiRideDto): Promise<PublicTaxiRide> {
    return this.taxi.trackingRate(token, body);
  }

  @Public()
  @AuthThrottle()
  @Post('line-review')
  @HttpCode(HttpStatus.OK)
  lineReview(@Param('token') token: string, @Body() body: ReviewDto): Promise<PublicTaxiRide> {
    return this.taxi.trackingLineReview(token, body);
  }
}

/** Taxi drivers: open requests at their lines' terminals and the ride they are on. */
@ApiTags('taxi')
@ApiBearerAuth()
@Controller({ path: 'me/taxi', version: '1' })
export class TaxiDriverController {
  constructor(
    private readonly taxi: TaxiService,
    private readonly events: TaxiEventsService,
  ) {}

  /** Server-sent events for the driver's board (ADR-298): `changed` when the board may differ. */
  @Sse('stream')
  @Header('Cache-Control', 'no-cache, no-transform')
  @Header('X-Accel-Buffering', 'no')
  @Header('Content-Encoding', 'identity')
  stream(@CurrentAuth() auth: Authenticated): Observable<MessageEvent> {
    return this.events.driverStream(auth.user.id);
  }

  @Get()
  board(@CurrentAuth() auth: Authenticated): Promise<DriverTaxiBoard> {
    return this.taxi.driverBoard(auth.user.id);
  }

  /** An online driver's position, every few seconds: nearby requests first (ADR-041). */
  @Put('location')
  @HttpCode(HttpStatus.NO_CONTENT)
  location(@CurrentAuth() auth: Authenticated, @Body() body: DriverLocationDto): Promise<void> {
    return this.taxi.setLocation(auth, body);
  }

  /** "En línea" / "Desconectado": only online drivers see, accept and hear about requests. */
  @Put('availability')
  availability(
    @CurrentAuth() auth: Authenticated,
    @Body() body: DriverAvailabilityDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverTaxiBoard> {
    return this.taxi.setAvailability(auth, body.online, meta);
  }

  /** "Hoy voy a Tucupita" (ADR-322): what the driver announced and what they may announce. */
  @Get('announcements')
  announcements(@CurrentAuth() auth: Authenticated): Promise<DriverAnnouncements> {
    return this.taxi.announcements(auth.user.id);
  }

  @Post('announcements')
  announce(
    @CurrentAuth() auth: Authenticated,
    @Body() body: CreateAnnouncementDto,
  ): Promise<DriverAnnouncements> {
    return this.taxi.announce(auth, body);
  }

  @Post('announcements/:announcementId/cancel')
  @HttpCode(HttpStatus.OK)
  cancelAnnouncement(
    @CurrentAuth() auth: Authenticated,
    @Param('announcementId', ParseUUIDPipe) announcementId: string,
  ): Promise<DriverAnnouncements> {
    return this.taxi.cancelAnnouncement(auth.user.id, announcementId);
  }

  @Post('rides/:rideId/accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @Body() body: AcceptTaxiRideDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OperatorTaxiRide> {
    return this.taxi.accept(auth, rideId, body, meta);
  }

  @Post('rides/:rideId/pickup')
  @HttpCode(HttpStatus.OK)
  pickup(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @Body() body: PickUpTaxiRideDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OperatorTaxiRide | null> {
    return this.taxi.driverStep(auth, rideId, 'pickup', meta, { pickupCode: body.pickupCode });
  }

  @Post('rides/:rideId/complete')
  @HttpCode(HttpStatus.OK)
  complete(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @Body() body: CompleteTaxiRideDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OperatorTaxiRide | null> {
    return this.taxi.driverStep(auth, rideId, 'complete', meta, {
      feesCollected: body.feesCollected,
    });
  }

  @Post('rides/:rideId/release')
  @HttpCode(HttpStatus.NO_CONTENT)
  async release(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.taxi.driverStep(auth, rideId, 'release', meta);
  }

  /** Waited at the pickup and the passenger did not come (ADR-083). */
  @Post('rides/:rideId/no-show')
  @HttpCode(HttpStatus.NO_CONTENT)
  async noShow(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.taxi.driverStep(auth, rideId, 'no_show', meta);
  }

  /** The driver's emergency button during the ride (ADR-043). */
  @Post('rides/:rideId/sos')
  @HttpCode(HttpStatus.OK)
  sos(
    @CurrentAuth() auth: Authenticated,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SafetyIncident> {
    return this.taxi.sos(auth, rideId, 'driver', meta);
  }
}

/** Taxi lines: the terminals they serve, and their dispatchers' board. */
@ApiTags('taxi')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/taxi', version: '1' })
export class TaxiLineController {
  constructor(private readonly taxi: TaxiService) {}

  /** Taxi and motorcycle taxi lines: fixed fares to ride stretches on demand (ADR-028). */
  @Get('stretch-fares')
  @RequireOrganizationAccess()
  stretchFares(@CurrentOrganization() access: OrganizationAccess): Promise<OnDemandFare[]> {
    return this.taxi.faresOf(access);
  }

  @Put('stretch-fares')
  @RequireOrganizationAccess('routes.manage')
  replaceStretchFares(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: ReplaceOnDemandFaresDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OnDemandFare[]> {
    return this.taxi.replaceFares(access, body, auth, meta);
  }

  @Get('terminals')
  @RequireOrganizationAccess()
  terminals(@CurrentOrganization() access: OrganizationAccess): Promise<StopSummary[]> {
    return this.taxi.terminalsOf(access);
  }

  @Get('availability-map')
  @RequireOrganizationAccess()
  availabilityMap(@CurrentOrganization() access: OrganizationAccess): AvailabilityMapSetting {
    return this.taxi.availabilityMapOf(access);
  }

  @Put('availability-map')
  @RequireOrganizationAccess('routes.manage')
  setAvailabilityMap(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: AvailabilityMapDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AvailabilityMapSetting> {
    return this.taxi.setAvailabilityMap(access, body.on, auth, meta);
  }

  @Put('terminals')
  @RequireOrganizationAccess('routes.manage')
  replaceTerminals(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: ReplaceTaxiTerminalsDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<StopSummary[]> {
    return this.taxi.replaceTerminals(access, body.stopIds, auth, meta);
  }

  @Get()
  @RequireOrganizationAccess('operations.dispatch')
  board(@CurrentOrganization() access: OrganizationAccess): Promise<TaxiDispatchBoard> {
    return this.taxi.dispatchBoard(access);
  }

  @Post('rides/:rideId/assign')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationAccess('operations.dispatch')
  assign(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @Body() body: AssignTaxiRideDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OperatorTaxiRide> {
    return this.taxi.assign(access, rideId, body, auth, meta);
  }

  @Post('rides/:rideId/release')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationAccess('operations.dispatch')
  release(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('rideId', ParseUUIDPipe) rideId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.taxi.release(access, rideId, auth, meta);
  }
}

/** Platform staff: drivers suspended from the independent drivers' line for low ratings (ADR-044). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('independents.manage')
@Controller({ path: 'admin/driver-suspensions', version: '1' })
export class AdminDriverQualityController {
  constructor(private readonly quality: DriverQualityService) {}

  @Get()
  list(): Promise<DriverSuspension[]> {
    return this.quality.suspensions();
  }

  @Post(':suspensionId/lift')
  @HttpCode(HttpStatus.NO_CONTENT)
  lift(
    @CurrentAuth() auth: Authenticated,
    @Param('suspensionId', ParseUUIDPipe) suspensionId: string,
    @Body() body: LiftDriverSuspensionDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.quality.lift(auth, suspensionId, body, meta);
  }
}

/** Terminal rides quoted far below their terminal's usual fare, for finance to look at (ADR-079). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin/taxi/low-fares', version: '1' })
export class AdminLowFaresController {
  constructor(private readonly lowFares: LowFaresService) {}

  @Get()
  list(): Promise<LowFareRide[]> {
    return this.lowFares.list();
  }

  @Get('settings')
  settings(): Promise<LowFareSettings> {
    return this.lowFares.settings();
  }

  @Put('settings')
  saveSettings(
    @CurrentAuth() auth: Authenticated,
    @Body() body: LowFareSettingsDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<LowFareSettings> {
    return this.lowFares.saveSettings(auth, body, meta);
  }
}
