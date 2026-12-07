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
import type { CreatedIndependentAccessCode, IndependentAccessCode } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { AccessCodesService } from './access-codes.service.js';
import { CreateIndependentAccessCodeDto } from './organizations.dto.js';

/**
 * Platform staff: independent drivers without e-mail (ADR-065). The code gives an account; the
 * driver then fills in the usual application, which a reviewer approves like any other.
 */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('applications.review')
@Controller({ path: 'admin/independent-access-codes', version: '1' })
export class AdminIndependentCodesController {
  constructor(private readonly accessCodes: AccessCodesService) {}

  @Get()
  list(): Promise<IndependentAccessCode[]> {
    return this.accessCodes.listIndependent();
  }

  @Post()
  create(
    @Body() body: CreateIndependentAccessCodeDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<CreatedIndependentAccessCode> {
    return this.accessCodes.createIndependent(body, auth, meta);
  }

  @Delete(':codeId')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(
    @Param('codeId', ParseUUIDPipe) codeId: string,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    return this.accessCodes.revokeIndependent(codeId, auth, meta);
  }
}
