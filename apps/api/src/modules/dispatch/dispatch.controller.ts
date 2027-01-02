import {
  Body,
  Controller,
  Delete,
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
import type {
  BookingFollowLink,
  BookingLive,
  PublicFollow,
  CancelDepartureResult,
  DispatchBoard,
  DispatchDeparture,
  DriverManifest,
  DriverRouteOption,
  DriverSummary,
  DriverTrip,
  OpenDeparture,
  MovePassengersResult,
  RouteLive,
  SetDepartureDelayResult,
  SetServiceNoticeResult,
  DispatchHistoryEntry,
} from '@vtp/shared-types';
import { TtlCache } from '../../common/ttl-cache.js';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { BookingsService } from '../bookings/bookings.service.js';
import {
  AssignTripDto,
  CancelDepartureDto,
  ConfirmDepartureDto,
  DispatchDateQueryDto,
  DriverPositionDto,
  DriverSharingDto,
  MovePassengersDto,
  ClaimDepartureDto,
  PublishDepartureDto,
  PublishProvisionalDepartureDto,
  SetDepartureDelayDto,
  SetServiceNoticeDto,
  MarkTripDto,
} from './dispatch.dto.js';
import { DriverSummaryService } from './driver-summary.service.js';
import { DispatchService } from './dispatch.service.js';
import { LiveMapService } from './live-map.service.js';

/** Dispatchers assign a vehicle and a driver to each departure. */
@ApiTags('dispatch')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/dispatch', version: '1' })
export class DispatchController {
  constructor(
    private readonly dispatch: DispatchService,
    private readonly bookings: BookingsService,
  ) {}

  @Get()
  @RequireOrganizationAccess('operations.dispatch')
  board(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: DispatchDateQueryDto,
  ): Promise<DispatchBoard> {
    return this.dispatch.board(access.organization.id, query.date);
  }

  /** Who did what to a departure (assigned, confirmed, delayed, cancelled…). */
  @Get('history')
  @RequireOrganizationAccess('operations.dispatch')
  history(
    @CurrentOrganization() access: OrganizationAccess,
    @Query('tripId', ParseUUIDPipe) tripId: string,
  ): Promise<DispatchHistoryEntry[]> {
    return this.dispatch.history(access.organization.id, tripId);
  }

  @Put('assignment')
  @RequireOrganizationAccess('operations.dispatch')
  assign(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: AssignTripDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DispatchDeparture> {
    return this.dispatch.assign(access, body, auth, meta);
  }

  /** The carrier explicitly confirms that this assigned departure will operate. */
  @Post('confirm')
  @RequireOrganizationAccess('operations.dispatch')
  @HttpCode(HttpStatus.OK)
  confirm(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: ConfirmDepartureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DispatchDeparture> {
    return this.dispatch.confirmDeparture(access, body, auth, meta);
  }

  /** "Sale con retraso" (ADR-142): a departure leaves late, or on time again. */
  @Post('delay')
  @RequireOrganizationAccess('operations.dispatch')
  @HttpCode(HttpStatus.OK)
  delay(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: SetDepartureDelayDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SetDepartureDelayResult> {
    return this.dispatch.setDelay(access, body, auth, meta);
  }

  /** "Sin servicio" (ADR-058): a route is not running (or runs again). */
  @Post('service-notice')
  @RequireOrganizationAccess('operations.dispatch')
  @HttpCode(HttpStatus.OK)
  serviceNotice(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: SetServiceNoticeDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SetServiceNoticeResult> {
    return this.dispatch.setServiceNotice(access, body, auth, meta);
  }

  /** A backup car (ADR-055): moves passengers to another departure of the same route and day. */
  @Post('move')
  @RequireOrganizationAccess('operations.dispatch')
  @HttpCode(HttpStatus.OK)
  move(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: MovePassengersDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MovePassengersResult> {
    return this.bookings.moveToDeparture(access.organization.id, body, auth, meta);
  }

  /** Cancels a departure before it leaves: releases or fully refunds every booking. */
  @Post('cancel')
  @RequireOrganizationAccess('operations.dispatch')
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: CancelDepartureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CancelDepartureResult> {
    return this.bookings.cancelDeparture(access.organization.id, body, auth, meta);
  }
}

/** Drivers: the trips assigned to them and who rides. */
@ApiTags('dispatch')
@ApiBearerAuth()
@Controller({ path: 'me/driving', version: '1' })
export class DriverController {
  constructor(
    private readonly dispatch: DispatchService,
    private readonly liveMap: LiveMapService,
    private readonly summaries: DriverSummaryService,
  ) {}

  /** What the driver did in the last 7 or 30 days (ADR-151). */
  @Get('summary')
  summary(
    @CurrentAuth() auth: Authenticated,
    @Query('days') days?: string,
  ): Promise<DriverSummary> {
    return this.summaries.summary(auth.user.id, Number(days) === 30 ? 30 : 7);
  }

  @Get()
  trips(@CurrentAuth() auth: Authenticated): Promise<DriverTrip[]> {
    return this.dispatch.driving(auth.user.id);
  }

  /** Routes where the driver may publish a departure with "Voy saliendo" (ADR-056). */
  @Get('routes')
  routes(@CurrentAuth() auth: Authenticated): Promise<DriverRouteOption[]> {
    return this.dispatch.driverRoutes(auth.user.id);
  }

  /** "Voy saliendo": a departure today, driven by the driver (ADR-056). */
  @Post('departures')
  publish(
    @CurrentAuth() auth: Authenticated,
    @Body() body: PublishDepartureDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverTrip> {
    return this.dispatch.publishDeparture(auth, body, meta);
  }

  /** The driver cancels a departure they published, before it leaves (ADR-323). */
  @Delete('departures/:tripId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancelPublished(
    @CurrentAuth() auth: Authenticated,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.dispatch.cancelOwnDeparture(auth, tripId, meta);
  }

  /** A departure to a locality still in review, marked «por confirmar» (ADR-322). */
  @Post('provisional-departures')
  publishProvisional(
    @CurrentAuth() auth: Authenticated,
    @Body() body: PublishProvisionalDepartureDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverTrip> {
    return this.dispatch.publishProvisionalDeparture(auth, body, meta);
  }

  /** Free departures of the platform's line that the driver may take (ADR-205). */
  @Get('open')
  open(@CurrentAuth() auth: Authenticated): Promise<OpenDeparture[]> {
    return this.dispatch.openDepartures(auth.user.id);
  }

  /** Takes a free departure with the driver's own vehicle; the first request wins (ADR-205). */
  @Post('claims')
  claim(
    @CurrentAuth() auth: Authenticated,
    @Body() body: ClaimDepartureDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverTrip> {
    return this.dispatch.claimDeparture(auth, body, meta);
  }

  /** Gives back a departure taken, before it leaves (ADR-205). */
  @Delete('claims/:tripId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async release(
    @CurrentAuth() auth: Authenticated,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.dispatch.releaseDeparture(auth, tripId, meta);
  }

  /** The phone reports where the car is, every few seconds while sharing (ADR-062). */
  @Put(':tripId/position')
  @HttpCode(HttpStatus.NO_CONTENT)
  async position(
    @CurrentAuth() auth: Authenticated,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: DriverPositionDto,
  ): Promise<void> {
    await this.liveMap.report(auth.user.id, tripId, body);
  }

  /** Turns sharing on, or pauses it (ADR-062). */
  @Put(':tripId/sharing')
  @HttpCode(HttpStatus.NO_CONTENT)
  async sharing(
    @CurrentAuth() auth: Authenticated,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: DriverSharingDto,
  ): Promise<void> {
    await this.liveMap.setSharing(auth.user.id, tripId, body.on);
  }

  @Post(':tripId/depart')
  @HttpCode(HttpStatus.OK)
  depart(
    @CurrentAuth() auth: Authenticated,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: MarkTripDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverTrip> {
    return this.dispatch.markTrip(auth, tripId, 'depart', meta, body.at);
  }

  @Post(':tripId/arrive')
  @HttpCode(HttpStatus.OK)
  arrive(
    @CurrentAuth() auth: Authenticated,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: MarkTripDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverTrip> {
    return this.dispatch.markTrip(auth, tripId, 'arrive', meta, body.at);
  }

  @Post(':tripId/stops/:stopId/arrived')
  @HttpCode(HttpStatus.OK)
  arrivedAtStop(
    @CurrentAuth() auth: Authenticated,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('stopId', ParseUUIDPipe) stopId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DriverManifest['stops']> {
    return this.dispatch.arrivedAtStop(auth, tripId, stopId, meta);
  }

  @Get(':tripId/passengers')
  passengers(
    @CurrentAuth() auth: Authenticated,
    @Param('tripId', ParseUUIDPipe) tripId: string,
  ): Promise<DriverManifest> {
    return this.dispatch.driverManifest(auth.user.id, tripId);
  }
}

/** The map of a route's cars (ADR-062). */
/** How long the live positions of a route are answered from memory. */
const ROUTE_LIVE_CACHE_MS = 5_000;

@ApiTags('dispatch')
@Controller({ version: '1' })
export class LiveMapController {
  /**
   * The public page of a route asks again every 15 seconds for everyone who has it open; the
   * answer is the same for all of them, so it is kept for a few seconds (ADR-273).
   */
  private readonly routeCache = new TtlCache<RouteLive>(ROUTE_LIVE_CACHE_MS);

  constructor(private readonly liveMap: LiveMapService) {}

  /** Public: the cars on the way, only when the line shows its map to everyone. */
  @Public()
  @Get('routes/:routeId/live')
  route(@Param('routeId', ParseUUIDPipe) routeId: string): Promise<RouteLive> {
    return this.routeCache.get(routeId, () => this.liveMap.routeLive(routeId));
  }

  /** Where the passenger's car is. */
  @ApiBearerAuth()
  @Get('me/bookings/:bookingId/live')
  booking(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<BookingLive> {
    return this.liveMap.bookingLive(auth.user.id, bookingId);
  }

  /** The passenger switches on the private link for a relative (or gets the same one again). */
  @ApiBearerAuth()
  @Post('me/bookings/:bookingId/follow-link')
  @HttpCode(HttpStatus.OK)
  createFollowLink(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<BookingFollowLink> {
    return this.liveMap.createFollowLink(auth.user.id, bookingId);
  }

  /** The passenger switches it off: the link stops working at once. */
  @ApiBearerAuth()
  @Delete('me/bookings/:bookingId/follow-link')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeFollowLink(
    @CurrentAuth() auth: Authenticated,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<void> {
    return this.liveMap.revokeFollowLink(auth.user.id, bookingId);
  }

  /** Public: the relative's page. The token is the secret (144 random bits). */
  @Public()
  @Get('follow/:token')
  follow(@Param('token') token: string): Promise<PublicFollow> {
    return this.liveMap.followView(token);
  }
}
