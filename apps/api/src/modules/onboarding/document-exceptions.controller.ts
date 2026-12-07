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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { DocumentException, DocumentExceptionRule } from '@vtp/shared-types';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import { DocumentExceptionsService } from './document-exceptions.service.js';
import { GrantDocumentExceptionDto, SetDocumentExceptionRulesDto } from './onboarding.dto.js';

/** Platform staff: which documents can be waived for a limited time (ADR-072). */
@ApiTags('admin')
@ApiBearerAuth()
@Controller({ path: 'admin/document-exception-rules', version: '1' })
export class AdminDocumentExceptionRulesController {
  constructor(private readonly exceptions: DocumentExceptionsService) {}

  @RequirePlatformPermission('applications.view')
  @Get()
  rules(): Promise<DocumentExceptionRule[]> {
    return this.exceptions.rules();
  }

  @RequirePlatformPermission('kyc.configure')
  @Put()
  setRules(
    @CurrentAuth() auth: Authenticated,
    @Body() body: SetDocumentExceptionRulesDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DocumentExceptionRule[]> {
    return this.exceptions.setRules(auth, body.rules, meta);
  }
}

/** Platform staff: grant or cancel an exception on one application. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('applications.review')
@Controller({ path: 'admin/applications/:applicationId/exceptions', version: '1' })
export class AdminApplicationExceptionsController {
  constructor(private readonly exceptions: DocumentExceptionsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  grant(
    @CurrentAuth() auth: Authenticated,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Body() body: GrantDocumentExceptionDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DocumentException[]> {
    return this.exceptions.grant(auth, applicationId, body, meta);
  }

  @Delete(':exceptionId')
  revoke(
    @CurrentAuth() auth: Authenticated,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Param('exceptionId', ParseUUIDPipe) exceptionId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DocumentException[]> {
    return this.exceptions.revoke(auth, applicationId, exceptionId, meta);
  }
}

/** The driver confirms they read the conditions of an exception granted to them. */
@ApiTags('onboarding')
@ApiBearerAuth()
@Controller({ path: 'me/application/exceptions', version: '1' })
export class MyDocumentExceptionsController {
  constructor(private readonly exceptions: DocumentExceptionsService) {}

  @Post(':exceptionId/acknowledge')
  @HttpCode(HttpStatus.OK)
  acknowledge(
    @CurrentAuth() auth: Authenticated,
    @Param('exceptionId', ParseUUIDPipe) exceptionId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<DocumentException[]> {
    return this.exceptions.acknowledge(auth, exceptionId, meta);
  }
}
