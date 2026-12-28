import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  SUPPORT_TICKET_STATUSES,
  type AdminSupportTicketDetail,
  type AdminSupportCounts,
  type AdminSupportMetrics,
  type AdminSupportTicketSummary,
  type SupportTicketDetail,
  type SupportTicketStatus,
  type SupportTicketSummary,
} from '@vtp/shared-types';
import { ApiException } from '../../common/errors/api.exception.js';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CreateSupportTicketDto,
  RateSupportTicketDto,
  ReplySupportTicketDto,
} from './support-tickets.dto.js';
import { SupportTicketsService } from './support-tickets.service.js';

/** The person's own requests to VTP support (ADR-237). */
@ApiTags('support')
@ApiBearerAuth()
@Controller({ path: 'me/support/tickets', version: '1' })
export class MySupportTicketsController {
  constructor(private readonly tickets: SupportTicketsService) {}

  @Get()
  list(@CurrentAuth() auth: Authenticated): Promise<SupportTicketSummary[]> {
    return this.tickets.listMine(auth);
  }

  @Post()
  create(
    @CurrentAuth() auth: Authenticated,
    @Body() body: CreateSupportTicketDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<SupportTicketDetail> {
    return this.tickets.create(auth, body, meta);
  }

  @Get(':id')
  get(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SupportTicketDetail> {
    return this.tickets.getMine(auth, id);
  }

  @Post(':id/messages')
  reply(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReplySupportTicketDto,
  ): Promise<SupportTicketDetail> {
    return this.tickets.reply(auth, id, body.body);
  }

  @Post(':id/close')
  close(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SupportTicketDetail> {
    return this.tickets.closeMine(auth, id);
  }

  @Post(':id/rating')
  rate(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RateSupportTicketDto,
  ): Promise<SupportTicketDetail> {
    return this.tickets.rate(auth, id, body);
  }
}

/** The support team's inbox. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('support.manage')
@Controller({ path: 'admin/support/tickets', version: '1' })
export class AdminSupportTicketsController {
  constructor(private readonly tickets: SupportTicketsService) {}

  @Get('counts')
  counts(): Promise<AdminSupportCounts> {
    return this.tickets.adminCounts();
  }

  /** How fast and how well support answers (ADR-347). */
  @Get('metrics')
  metrics(): Promise<AdminSupportMetrics> {
    return this.tickets.adminMetrics();
  }

  @Get()
  list(@Query('status') status?: string): Promise<AdminSupportTicketSummary[]> {
    if (status && !SUPPORT_TICKET_STATUSES.includes(status as SupportTicketStatus)) {
      throw new ApiException('VALIDATION_FAILED', 'Unknown status', 400);
    }
    return this.tickets.adminList(status as SupportTicketStatus | undefined);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<AdminSupportTicketDetail> {
    return this.tickets.adminGet(id);
  }

  @Post(':id/messages')
  reply(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReplySupportTicketDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminSupportTicketDetail> {
    return this.tickets.adminReply(auth, id, body.body, meta);
  }

  @Post(':id/close')
  close(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<AdminSupportTicketDetail> {
    return this.tickets.adminClose(auth, id, meta);
  }
}
