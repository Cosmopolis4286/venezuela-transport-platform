import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { TerminalLink } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { RequestTerminalLinkDto } from './terminal-links.dto.js';
import { TerminalLinksService } from './terminal-links.service.js';

/** Which lines operate at which terminal (ADR-091). Managed by who runs each organization. */
@ApiTags('terminal-links')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/terminal-links', version: '1' })
export class TerminalLinksController {
  constructor(private readonly links: TerminalLinksService) {}

  /** The links this organization has, as a line or as a terminal. */
  @Get()
  @RequireOrganizationAccess('organization.manage')
  list(@CurrentOrganization() access: OrganizationAccess): Promise<TerminalLink[]> {
    return this.links.list(access);
  }

  /** The active terminals a line can ask. */
  @Get('terminals')
  @RequireOrganizationAccess('organization.manage')
  terminals(): Promise<{ id: string; name: string }[]> {
    return this.links.terminals();
  }

  @Post()
  @RequireOrganizationAccess('organization.manage')
  async request(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Body() body: RequestTerminalLinkDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.links.request(access, body.terminalOrganizationId, auth.user.id, meta);
  }

  @Post(':linkId/accept')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationAccess('organization.manage')
  accept(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.links.accept(access, linkId, auth.user.id, meta);
  }

  @Post(':linkId/end')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationAccess('organization.manage')
  end(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.links.end(access, linkId, auth.user.id, meta);
  }
}
