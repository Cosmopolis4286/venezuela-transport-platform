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
import type { AdminRoadReport, RoadReport } from '@vtp/shared-types';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  ConfirmRoadReportDto,
  CreateRoadReportDto,
  ModerateRoadReportDto,
  RejectRoadReportDto,
} from './road-reports.dto.js';
import { RoadReportsService } from './road-reports.service.js';

@ApiTags('road-reports')
@Controller({ version: '1' })
export class RoadReportsController {
  constructor(private readonly reports: RoadReportsService) {}

  /** Anyone can read the active reports; pending ones are marked as unverified. */
  @Public()
  @Get('road-reports')
  list(@Query('routeId') routeId?: string): Promise<RoadReport[]> {
    return this.reports.listActive(null, routeId || undefined);
  }

  /** The same list, with what the signed-in person reported and confirmed. */
  @ApiBearerAuth()
  @Get('me/road-reports')
  mine(@CurrentAuth() auth: Authenticated, @Query('routeId') routeId?: string) {
    return this.reports.listActive(auth.user.id, routeId || undefined);
  }

  @ApiBearerAuth()
  @Post('me/road-reports')
  create(@CurrentAuth() auth: Authenticated, @Body() body: CreateRoadReportDto) {
    return this.reports.create(auth, body);
  }

  @ApiBearerAuth()
  @Post('me/road-reports/:reportId/confirm')
  @HttpCode(HttpStatus.OK)
  confirm(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body() body: ConfirmRoadReportDto,
  ): Promise<RoadReport> {
    return this.reports.confirm(auth.user.id, reportId, body);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('roads.moderate')
@Controller({ path: 'admin/road-reports', version: '1' })
export class AdminRoadReportsController {
  constructor(private readonly reports: RoadReportsService) {}

  @Get()
  list(): Promise<AdminRoadReport[]> {
    return this.reports.adminList();
  }

  @Post(':reportId/verify')
  @HttpCode(HttpStatus.NO_CONTENT)
  verify(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body() body: ModerateRoadReportDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.reports.verify(auth, reportId, body.note, meta);
  }

  @Post(':reportId/resolve')
  @HttpCode(HttpStatus.NO_CONTENT)
  resolve(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body() body: ModerateRoadReportDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.reports.resolve(auth, reportId, body.note, meta);
  }

  @Post(':reportId/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  reject(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body() body: RejectRoadReportDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.reports.reject(auth, reportId, body.note, meta);
  }
}
