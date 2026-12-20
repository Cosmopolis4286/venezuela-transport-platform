import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { TripClosure } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { CloseTripDto, ReviewTripClosureDto, TripClosuresQueryDto } from './trip-closures.dto.js';
import { TripClosuresService } from './trip-closures.service.js';

/** The cash closing of a trip and the discrepancies the line reviews (ADR-186). */
@ApiTags('trip-closures')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId', version: '1' })
export class TripClosuresController {
  constructor(private readonly closures: TripClosuresService) {}

  @Post('trips/:tripId/close')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationAccess('trips.drive')
  close(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Body() body: CloseTripDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TripClosure> {
    return this.closures.close(access, tripId, body, auth, meta);
  }

  @Get('trip-closures')
  @RequireOrganizationAccess('reports.view')
  list(
    @CurrentOrganization() access: OrganizationAccess,
    @Query() query: TripClosuresQueryDto,
  ): Promise<TripClosure[]> {
    return this.closures.list(access, query.date);
  }

  @Post('trip-closures/:closureId/review')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationAccess('finance.manage')
  review(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('closureId', ParseUUIDPipe) closureId: string,
    @Body() body: ReviewTripClosureDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<TripClosure> {
    return this.closures.review(access, closureId, body.notes, auth, meta);
  }
}
