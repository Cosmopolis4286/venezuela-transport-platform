import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  STOP_PROPOSAL_STATUSES,
  type AdminStopProposal,
  type StopProposal,
  type StopProposalStatus,
} from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  ApproveStopProposalDto,
  MergeStopProposalDto,
  RejectStopProposalDto,
  StopProposalDto,
} from './stop-proposals.dto.js';
import { StopProposalsService } from './stop-proposals.service.js';

/** A driver proposes a locality that is not in the catalog (ADR-320). */
@ApiTags('network')
@ApiBearerAuth()
@Controller({ path: 'me/stop-proposals', version: '1' })
export class StopProposalsController {
  constructor(private readonly proposals: StopProposalsService) {}

  @Get()
  mine(@CurrentAuth() auth: Authenticated): Promise<StopProposal[]> {
    return this.proposals.mine(auth.user.id);
  }

  @Post()
  propose(
    @CurrentAuth() auth: Authenticated,
    @Body() body: StopProposalDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<StopProposal> {
    return this.proposals.propose(auth, body, meta);
  }
}

/** VTP reviews the proposed localities. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('network.manage')
@Controller({ path: 'admin/stop-proposals', version: '1' })
export class AdminStopProposalsController {
  constructor(private readonly proposals: StopProposalsService) {}

  @RequirePlatformPermission('network.view')
  @Get()
  list(@Query('status') status?: string): Promise<AdminStopProposal[]> {
    const known = (STOP_PROPOSAL_STATUSES as readonly string[]).includes(status ?? '');
    return this.proposals.list(known ? (status as StopProposalStatus) : undefined);
  }

  @Post(':id/approve')
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ApproveStopProposalDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<StopProposal> {
    return this.proposals.approve(id, body, auth, meta);
  }

  @Post(':id/merge')
  merge(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MergeStopProposalDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<StopProposal> {
    return this.proposals.merge(id, body.stopId, auth, meta);
  }

  @Post(':id/reject')
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RejectStopProposalDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<StopProposal> {
    return this.proposals.reject(id, body.reason, auth, meta);
  }
}
