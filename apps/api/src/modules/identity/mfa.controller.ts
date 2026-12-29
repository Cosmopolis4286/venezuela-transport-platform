import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { MfaRecoveryCodesResponse, MfaSetupResponse, MfaStatus } from '@vtp/shared-types';
import { AllowMfaPending, AuthThrottle, CurrentAuth, ReqMeta } from './auth.decorators.js';
import { MfaCodeDto } from './dto/auth.dto.js';
import { MfaService } from './mfa.service.js';
import type { Authenticated, RequestMeta } from './sessions.service.js';

/** Two-step verification of the signed-in account (ADR-352). */
@ApiTags('me')
@ApiBearerAuth()
@Controller({ path: 'me/mfa', version: '1' })
export class MfaController {
  constructor(private readonly mfa: MfaService) {}

  @Get()
  @AllowMfaPending()
  status(@CurrentAuth() auth: Authenticated): Promise<MfaStatus> {
    return this.mfa.status(auth);
  }

  /** Open to a session still waiting for its code: both refuse an account that already has it (409). */
  @Post('setup')
  @AllowMfaPending()
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  setup(
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MfaSetupResponse> {
    return this.mfa.setup(auth, meta);
  }

  @Post('enable')
  @AllowMfaPending()
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  enable(
    @CurrentAuth() auth: Authenticated,
    @Body() body: MfaCodeDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MfaRecoveryCodesResponse> {
    return this.mfa.enable(auth, body.code, meta);
  }

  /** Unlocks the session after sign-in with a code from the app or a recovery code. */
  @Post('verify')
  @AllowMfaPending()
  @AuthThrottle()
  @HttpCode(HttpStatus.NO_CONTENT)
  async verify(
    @CurrentAuth() auth: Authenticated,
    @Body() body: MfaCodeDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.mfa.verify(auth, body.code, meta);
  }

  @Post('recovery-codes')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  recoveryCodes(
    @CurrentAuth() auth: Authenticated,
    @Body() body: MfaCodeDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<MfaRecoveryCodesResponse> {
    return this.mfa.regenerateRecoveryCodes(auth, body.code, meta);
  }

  @Post('disable')
  @AuthThrottle()
  @HttpCode(HttpStatus.NO_CONTENT)
  async disable(
    @CurrentAuth() auth: Authenticated,
    @Body() body: MfaCodeDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.mfa.disable(auth, body.code, meta);
  }
}
