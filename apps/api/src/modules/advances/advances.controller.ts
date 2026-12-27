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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AdminAdvances, MyAdvances } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  MarkAdvanceSentDto,
  RejectAdvanceDto,
  ReportAdvancePaymentDto,
  RequestAdvanceDto,
} from './advances.dto.js';
import { AdvancesService } from './advances.service.js';

@ApiTags('advances')
@ApiBearerAuth()
@Controller({ path: 'me/advances', version: '1' })
export class AdvancesController {
  constructor(private readonly advances: AdvancesService) {}

  @Get()
  mine(@CurrentAuth() auth: Authenticated): Promise<MyAdvances> {
    return this.advances.mine(auth.user.id);
  }

  @Post()
  request(
    @CurrentAuth() auth: Authenticated,
    @Body() body: RequestAdvanceDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MyAdvances> {
    return this.advances.request(auth, body, meta);
  }

  @Delete(':id')
  cancel(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MyAdvances> {
    return this.advances.cancel(auth, id, meta);
  }

  @Post(':id/payments')
  report(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReportAdvancePaymentDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MyAdvances> {
    return this.advances.reportPayment(auth, id, body, meta);
  }
}

/** Finance decides on advances: money, so `finance.manage`. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin/advances', version: '1' })
export class AdminAdvancesController {
  constructor(private readonly advances: AdvancesService) {}

  @Get()
  list(): Promise<AdminAdvances> {
    return this.advances.list();
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.NO_CONTENT)
  approve(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.advances.approve(auth, id, meta);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  reject(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RejectAdvanceDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.advances.reject(auth, id, body.reason, meta);
  }

  @Post(':id/sent')
  @HttpCode(HttpStatus.NO_CONTENT)
  sent(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MarkAdvanceSentDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.advances.markSent(auth, id, body, meta);
  }

  @Post(':id/payments/:reportId/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  confirmPayment(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.advances.confirmPayment(auth, id, reportId, meta);
  }

  @Post(':id/payments/:reportId/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  rejectPayment(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Body() body: RejectAdvanceDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.advances.rejectPayment(auth, id, reportId, body.reason, meta);
  }
}
