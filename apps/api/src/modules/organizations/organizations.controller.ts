import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type {
  OrganizationDocumentsResponse,
  AccessCode,
  AuthResponse,
  CreatedAccessCode,
  Organization,
  OrganizationInvitation,
  OrganizationMember,
  OrganizationMembershipSummary,
  OrganizationOverview,
} from '@vtp/shared-types';
import { AuthThrottle, CurrentAuth, Public, ReqMeta } from '../identity/auth.decorators.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { sendDocument } from '../onboarding/document-response.js';
import { AccessCodesService } from './access-codes.service.js';
import { InvitationsService } from './invitations.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from './organization-access.js';
import {
  OrganizationDocumentKindParamDto,
  UploadOrganizationDocumentDto,
  CreateAccessCodeDto,
  CreateInvitationDto,
  CreateOrganizationDto,
  UpdateMemberRoleDto,
  UpdateOrganizationDto,
  UseAccessCodeDto,
} from './organizations.dto.js';
import { OrganizationsService } from './organizations.service.js';
import {
  OrganizationDocumentsService,
  type UploadedOrganizationFile,
} from './organization-documents.service.js';
import {
  OrganizationBrandLogosService,
  type OrganizationBrandLogoFile,
} from './organization-brand-logos.service.js';

@ApiTags('organizations')
@ApiBearerAuth()
@Controller({ path: 'organizations', version: '1' })
export class OrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly invitations: InvitationsService,
    private readonly accessCodes: AccessCodesService,
    private readonly brandLogos: OrganizationBrandLogosService,
  ) {}

  /** Registers a bus company, taxi line or terminal. The caller becomes its owner. */
  @Post()
  create(
    @CurrentAuth() auth: Authenticated,
    @Body() body: CreateOrganizationDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OrganizationMembershipSummary> {
    return this.organizations.create(auth, body, meta);
  }

  @Get(':organizationId')
  @RequireOrganizationAccess()
  get(@CurrentOrganization() access: OrganizationAccess): OrganizationMembershipSummary {
    return this.organizations.summary(access.organization, access.membership.role);
  }

  /** Counts for the panel's home: first steps, badges and alerts (ADR-250). */
  @Get(':organizationId/overview')
  @RequireOrganizationAccess()
  overview(@CurrentOrganization() access: OrganizationAccess): Promise<OrganizationOverview> {
    return this.organizations.overview(access.organization.id);
  }

  @Patch(':organizationId')
  @RequireOrganizationAccess('organization.manage')
  update(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: UpdateOrganizationDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<Organization> {
    return this.organizations.update(access, body, auth, meta);
  }

  @Put(':organizationId/brand-logo')
  @RequireOrganizationAccess('organization.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  uploadBrandLogo(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ brandLogoUrl: string }> {
    return this.brandLogos.upload(access.organization.id, auth, file, meta);
  }

  @Delete(':organizationId/brand-logo')
  @RequireOrganizationAccess('organization.manage')
  removeBrandLogo(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ brandLogoUrl: null }> {
    return this.brandLogos.remove(access.organization.id, auth, meta);
  }

  @Get(':organizationId/brand-logo/file')
  @Public()
  async brandLogoFile(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file: OrganizationBrandLogoFile = await this.brandLogos.file(organizationId);
    res.set({
      'Content-Type': file.contentType,
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(file.stream);
  }

  @Get(':organizationId/members')
  @RequireOrganizationAccess('members.view')
  members(@CurrentOrganization() access: OrganizationAccess): Promise<OrganizationMember[]> {
    return this.organizations.listMembers(access.organization.id);
  }

  @Patch(':organizationId/members/:userId')
  @RequireOrganizationAccess('members.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  changeRole(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: UpdateMemberRoleDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.organizations.changeMemberRole(access, userId, body.role, auth, meta);
  }

  @Delete(':organizationId/members/:userId')
  @RequireOrganizationAccess('members.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeMember(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.organizations.removeMember(access, userId, auth, meta);
  }

  @Post(':organizationId/invitations')
  @RequireOrganizationAccess('members.manage')
  invite(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: CreateInvitationDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OrganizationInvitation> {
    return this.invitations.create(access, body, auth, meta);
  }

  @Get(':organizationId/invitations')
  @RequireOrganizationAccess('members.manage')
  listInvitations(
    @CurrentOrganization() access: OrganizationAccess,
  ): Promise<OrganizationInvitation[]> {
    return this.invitations.listForOrganization(access.organization.id);
  }

  /** Access codes for drivers without e-mail (ADR-061). */
  @Get(':organizationId/access-codes')
  @RequireOrganizationAccess('members.manage')
  listAccessCodes(@CurrentOrganization() access: OrganizationAccess): Promise<AccessCode[]> {
    return this.accessCodes.list(access.organization.id);
  }

  @Post(':organizationId/access-codes')
  @RequireOrganizationAccess('members.manage')
  createAccessCode(
    @CurrentOrganization() access: OrganizationAccess,
    @Body() body: CreateAccessCodeDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CreatedAccessCode> {
    return this.accessCodes.create(access, body, auth, meta);
  }

  @Delete(':organizationId/access-codes/:codeId')
  @RequireOrganizationAccess('members.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeAccessCode(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('codeId', ParseUUIDPipe) codeId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.accessCodes.revoke(access, codeId, auth, meta);
  }

  @Delete(':organizationId/invitations/:invitationId')
  @RequireOrganizationAccess('members.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeInvitation(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.invitations.revoke(access, invitationId, auth, meta);
  }
}

/** A driver without e-mail signs in with the code the company gave (ADR-061). */
@ApiTags('auth')
@Controller({ path: 'auth/access-code', version: '1' })
export class AccessCodeAuthController {
  constructor(private readonly accessCodes: AccessCodesService) {}

  @Public()
  @AuthThrottle()
  @Post()
  @HttpCode(HttpStatus.OK)
  use(@Body() body: UseAccessCodeDto, @ReqMeta() meta: RequestMeta): Promise<AuthResponse> {
    return this.accessCodes.use(body.code, meta);
  }
}

/** The company's own papers for affiliation (ADR-204): JPG, PNG or PDF, reviewed by the platform. */
@ApiTags('organizations')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/documents', version: '1' })
export class OrganizationDocumentsController {
  constructor(private readonly documents: OrganizationDocumentsService) {}

  @Get()
  @RequireOrganizationAccess('organization.manage')
  list(@CurrentOrganization() access: OrganizationAccess): Promise<OrganizationDocumentsResponse> {
    return this.documents.list(access.organization.id);
  }

  /** Uploads or replaces one document (multipart field `file`); a replaced one is reviewed again. */
  @Put(':kind')
  @RequireOrganizationAccess('organization.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 52_428_800, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        expiresOn: { type: 'string', example: '2028-12-31' },
      },
    },
  })
  upload(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Param() params: OrganizationDocumentKindParamDto,
    @UploadedFile() file: UploadedOrganizationFile | undefined,
    @Body() body: UploadOrganizationDocumentDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<OrganizationDocumentsResponse> {
    return this.documents.upload(
      access.organization.id,
      params.kind,
      file,
      body.expiresOn,
      auth,
      meta,
    );
  }

  @Get(':documentId/file')
  @RequireOrganizationAccess('organization.manage')
  async file(
    @CurrentOrganization() access: OrganizationAccess,
    @CurrentAuth() auth: Authenticated,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    return sendDocument(
      res,
      await this.documents.download(access.organization.id, documentId, auth, meta, false),
    );
  }
}
