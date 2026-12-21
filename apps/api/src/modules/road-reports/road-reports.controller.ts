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
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { AdminRoadReport, RoadReport, RoadReportRoutes } from '@vtp/shared-types';
import type { Response } from 'express';
import { CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  ConfirmRoadReportDto,
  CreateRoadReportDto,
  ModerateRoadReportDto,
  RejectRoadReportDto,
} from './road-reports.dto.js';
import {
  RoadReportsService,
  type EvidenceFile,
  type EvidenceUpload,
} from './road-reports.service.js';

/** Sent to be shown, never cached by the phone or a proxy. */
function sendEvidence(res: Response, file: EvidenceFile): StreamableFile {
  res.set({
    'Content-Type': file.contentType,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
  });
  return new StreamableFile(file.stream);
}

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

  /** Where the signed-in person may report: any route (staff) or only the ones they travelled. */
  @ApiBearerAuth()
  @Get('me/road-reports/routes')
  reportableRoutes(@CurrentAuth() auth: Authenticated): Promise<RoadReportRoutes> {
    return this.reports.reportableRoutes(auth);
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

  /** One photo of the problem (multipart field `file`, JPG or PNG), only by the reporter. */
  @ApiBearerAuth()
  @Put('me/road-reports/:reportId/evidence')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  attachEvidence(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @UploadedFile() file: EvidenceUpload | undefined,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RoadReport> {
    return this.reports.attachEvidence(auth, reportId, file, meta);
  }

  /** The reporter removes their photo (the file is deleted); the report stays. */
  @ApiBearerAuth()
  @Delete('me/road-reports/:reportId/evidence')
  removeEvidence(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<RoadReport> {
    return this.reports.removeEvidence(auth, reportId, meta);
  }

  /** The photo: the reporter's own, or any once the report is verified. */
  @ApiBearerAuth()
  @Get('me/road-reports/:reportId/evidence')
  async evidence(
    @CurrentAuth() auth: Authenticated,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendEvidence(res, await this.reports.evidenceFile(auth.user.id, reportId, false));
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

  @Get(':reportId/evidence')
  async evidence(
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendEvidence(res, await this.reports.evidenceFile(null, reportId, true));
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
