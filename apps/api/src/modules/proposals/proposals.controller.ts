import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Proposal, ProposalSummary } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { ProposalDto } from './proposals.dto.js';
import { ProposalsService } from './proposals.service.js';

/** Proposals and agreements printed for transport companies: platform administrators only. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('proposals.manage')
@Controller({ path: 'admin/proposals', version: '1' })
export class ProposalsController {
  constructor(private readonly proposals: ProposalsService) {}

  @Get()
  list(): Promise<ProposalSummary[]> {
    return this.proposals.list();
  }

  @Post()
  create(
    @Body() body: ProposalDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Proposal> {
    return this.proposals.create(body, auth, meta);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<Proposal> {
    return this.proposals.get(id);
  }

  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProposalDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Proposal> {
    return this.proposals.update(id, body, auth, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.proposals.remove(id, auth, meta);
  }
}
