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
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import {
  COLLECTION_REQUEST_NOTE_MAX,
  type AdminCollectionRequest,
  type CreateCollectionRequestRequest,
  type DecideCollectionRequestRequest,
  type OrganizationCollectionRequests,
} from '@vtp/shared-types';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { CollectionRequestsService } from './collection-requests.service.js';

class CreateCollectionRequestDto implements CreateCollectionRequestRequest {
  @ApiProperty({ description: 'Why the organization wants to collect with its own accounts' })
  @IsString()
  @MaxLength(COLLECTION_REQUEST_NOTE_MAX * 2)
  note!: string;
}

class DecideCollectionRequestDto implements DecideCollectionRequestRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

/** An organization asks to collect with its own accounts (ADR-192). */
@ApiTags('payments')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/collection-requests', version: '1' })
export class OrganizationCollectionRequestsController {
  constructor(private readonly requests: CollectionRequestsService) {}

  @Get()
  @RequireOrganizationAccess('finance.view')
  list(@CurrentOrganization() access: OrganizationAccess): Promise<OrganizationCollectionRequests> {
    return this.requests.forOrganization(access.organization.id);
  }

  @Post()
  @RequireOrganizationAccess('finance.manage')
  create(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: CreateCollectionRequestDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OrganizationCollectionRequests> {
    return this.requests.create(access.organization.id, body.note, auth, meta);
  }

  @Delete(':requestId')
  @RequireOrganizationAccess('finance.manage')
  cancel(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OrganizationCollectionRequests> {
    return this.requests.cancel(access.organization.id, requestId, auth, meta);
  }
}

/** Platform administrators answer the requests. Money: `finance.manage`. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('finance.manage')
@Controller({ path: 'admin/collection-requests', version: '1' })
export class AdminCollectionRequestsController {
  constructor(private readonly requests: CollectionRequestsService) {}

  @Get()
  pending(): Promise<AdminCollectionRequest[]> {
    return this.requests.pending();
  }

  @Post(':requestId/approve')
  @HttpCode(HttpStatus.NO_CONTENT)
  approve(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: DecideCollectionRequestDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.requests.approve(requestId, body.note, auth, meta);
  }

  @Post(':requestId/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  reject(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: DecideCollectionRequestDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.requests.reject(requestId, body.note ?? '', auth, meta);
  }
}
