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
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  IndependentLine,
  Organization,
  OrganizationDocumentsResponse,
  OrganizationMembershipSummary,
} from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  ReviewOrganizationDocumentDto,
  CreateIndependentLineDto,
  OrganizationStatusQueryDto,
  ReviewOrganizationDto,
} from './organizations.dto.js';
import { OrganizationsService } from './organizations.service.js';
import { OrganizationDocumentsService } from './organization-documents.service.js';
import { sendDocument } from '../onboarding/document-response.js';

/** Platform staff: review queue for newly registered organizations. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('organizations.review')
@Controller({ path: 'admin/organizations', version: '1' })
export class AdminOrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly documents: OrganizationDocumentsService,
  ) {}

  @RequirePlatformPermission('organizations.view')
  @Get()
  list(@Query() query: OrganizationStatusQueryDto): Promise<Organization[]> {
    return this.organizations.listByStatus(query.status ?? 'pending_review');
  }

  @Post(':organizationId/review')
  @HttpCode(HttpStatus.OK)
  review(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() body: ReviewOrganizationDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Organization> {
    return this.organizations.review(organizationId, body, auth, meta);
  }

  /** What the organization handed in (no files): to see what is missing before deciding. */
  @RequirePlatformPermission('organizations.view')
  @Get(':organizationId/documents')
  documentsOf(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ): Promise<OrganizationDocumentsResponse> {
    return this.documents.list(organizationId);
  }

  /** Streams one file; the access is audited. */
  @Get(':organizationId/documents/:documentId/file')
  async documentFile(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendDocument(
      res,
      await this.documents.download(organizationId, documentId, auth, meta, true),
    );
  }

  @Post(':organizationId/documents/:documentId/review')
  @HttpCode(HttpStatus.OK)
  reviewDocument(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Body() body: ReviewOrganizationDocumentDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OrganizationDocumentsResponse> {
    return this.documents.review(organizationId, documentId, body, auth, meta);
  }
}

/** Platform admins: the lines the platform runs for independent drivers (ADR-039). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('independents.manage')
@Controller({ path: 'admin/independent-lines', version: '1' })
export class AdminIndependentLinesController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  list(): Promise<IndependentLine[]> {
    return this.organizations.independentLines();
  }

  @Post()
  create(
    @Body() body: CreateIndependentLineDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OrganizationMembershipSummary> {
    return this.organizations.createIndependentLine(auth, body, meta);
  }
}
