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
import type {
  AuthResponse,
  PasskeyOptionsResponse,
  PasskeysResponse,
  PasskeyView,
} from '@vtp/shared-types';
import { ApiException } from '../../common/errors/api.exception.js';
import { AuthThrottle, CurrentAuth, Public, ReqMeta } from './auth.decorators.js';
import { PasskeyLoginDto, PasskeyRegisterDto } from './dto/auth.dto.js';
import { PasskeysService } from './passkeys.service.js';
import type { Authenticated, RequestMeta } from './sessions.service.js';

/** Passkeys: the signed-in person's own (`/me/passkeys`) and signing in with one (ADR-357). */
@ApiTags('passkeys')
@Controller({ version: '1' })
export class PasskeysController {
  constructor(private readonly passkeys: PasskeysService) {}

  @ApiBearerAuth()
  @Get('me/passkeys')
  list(@CurrentAuth() auth: Authenticated): Promise<PasskeysResponse> {
    return this.passkeys.list(auth.user.id);
  }

  @ApiBearerAuth()
  @Post('me/passkeys/options')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  registrationOptions(@CurrentAuth() auth: Authenticated): Promise<PasskeyOptionsResponse> {
    return this.passkeys.registrationOptions(auth);
  }

  @ApiBearerAuth()
  @Post('me/passkeys')
  @AuthThrottle()
  register(
    @CurrentAuth() auth: Authenticated,
    @Body() body: PasskeyRegisterDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PasskeyView> {
    return this.passkeys.register(auth, body, meta);
  }

  @ApiBearerAuth()
  @Delete('me/passkeys/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    if (!(await this.passkeys.remove(auth, id, meta))) {
      throw new ApiException('NOT_FOUND', 'Passkey not found', HttpStatus.NOT_FOUND);
    }
  }

  @Public()
  @Post('auth/passkey/options')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  loginOptions(): Promise<PasskeyOptionsResponse> {
    return this.passkeys.loginOptions();
  }

  @Public()
  @Post('auth/passkey/verify')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  login(@Body() body: PasskeyLoginDto, @ReqMeta() meta: RequestMeta): Promise<AuthResponse> {
    return this.passkeys.login(body, meta);
  }
}
