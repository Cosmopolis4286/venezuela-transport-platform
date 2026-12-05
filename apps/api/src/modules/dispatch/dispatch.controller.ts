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
import type {
  CancelDepartureResult,
  DispatchBoard,
  DispatchDeparture,
  DriverManifest,
  DriverRouteOption,
  DriverTrip,
  MovePassengersResult,
  SetServiceNoticeResult,
} from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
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
  DispatchDateQueryDto,
  MovePassengersDto,
  PublishDepartureDto,
  SetServiceNoticeDto,
  MarkTripDto,
} from './dispatch.dto.js';
import { DispatchService } from './dispatch.service.js';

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
  constructor(private readonly dispatch: DispatchService) {}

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
