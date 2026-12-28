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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  LEGAL_VERSION,
  type AccountSessionsResponse,
  type OtpChallengeResponse,
  type UserProfile,
} from '@vtp/shared-types';
import { ApiException } from '../../common/errors/api.exception.js';
import { AuditService } from '../audit/audit.service.js';
import { AllowMfaPending, AuthThrottle, CurrentAuth, ReqMeta } from './auth.decorators.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { AuthService } from './auth.service.js';
import { GuestService } from './guest.service.js';
import {
  AcceptTermsDto,
  ChangePasswordDto,
  ClaimGuestDto,
  ContactVerificationConfirmDto,
  OtpRequestDto,
  UpdateProfileDto,
  UpgradeGuestDto,
} from './dto/auth.dto.js';
import { SessionsService, type Authenticated, type RequestMeta } from './sessions.service.js';
import { UsersService } from './users.service.js';

@ApiTags('me')
@ApiBearerAuth()
@Controller({ path: 'me', version: '1' })
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly deletion: AccountDeletionService,
    private readonly guests: GuestService,
    private readonly sessions: SessionsService,
  ) {}

  /** A guest registers (e-mail and password) and keeps its trips (ADR-034). */
  @Post('account')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  upgradeGuest(
    @CurrentAuth() auth: Authenticated,
    @Body() body: UpgradeGuestDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UserProfile> {
    return this.guests.upgrade(auth, body, meta);
  }

  /** After signing in on a phone that bought as a guest: its trips move to this account. */
  @Post('claim-guest')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  claimGuest(
    @CurrentAuth() auth: Authenticated,
    @Body() body: ClaimGuestDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ bookings: number }> {
    return this.guests.claim(auth, body.guestAccessToken, meta);
  }

  /** Accepts the current Terms and Privacy Policy (after a new version is published). */
  @Post('terms')
  @HttpCode(HttpStatus.OK)
  async acceptTerms(
    @CurrentAuth() auth: Authenticated,
    @Body() body: AcceptTermsDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UserProfile> {
    if (body.version !== LEGAL_VERSION) {
      throw ApiException.conflict(
        `The current version is ${LEGAL_VERSION}; reload and accept it`,
        'RELOAD_AND_RETRY',
      );
    }
    const user = await this.users.acceptTerms(auth.user.id, LEGAL_VERSION);
    await this.audit.record({
      action: 'user.terms_accepted',
      actorUserId: user.id,
      ip: meta.ip,
      metadata: { version: LEGAL_VERSION },
    });
    return this.users.toProfile(user);
  }

  /**
   * Deletes the account: erases its personal data and signs it out everywhere. Refused while it
   * has upcoming paid trips, payments being checked or refunded, or is the only owner of an
   * organization.
   */
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteAccount(@CurrentAuth() auth: Authenticated, @ReqMeta() meta: RequestMeta): Promise<void> {
    return this.deletion.delete(auth, meta);
  }

  @AllowMfaPending()
  @Get()
  me(@CurrentAuth() auth: Authenticated): UserProfile {
    const profile = this.users.toProfile(auth.user);
    // A session of an account with two-step verification that has not passed it yet (mobile apps
    // learn it here when they reopen with a saved session, ADR-360).
    const mfaPending = Boolean(auth.user.mfaEnabledAt && !auth.session.mfaVerifiedAt);
    return mfaPending ? { ...profile, mfaPending: true } : profile;
  }

  @Patch()
  async update(
    @CurrentAuth() auth: Authenticated,
    @Body() body: UpdateProfileDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UserProfile> {
    const user = await this.users.updateProfile(auth.user.id, {
      firstName: body.firstName?.trim(),
      lastName: body.lastName?.trim(),
    });
    await this.audit.record({ action: 'user.profile_updated', actorUserId: user.id, ip: meta.ip });
    return this.users.toProfile(user);
  }

  /** Sends a code to add or verify an e-mail/phone on the signed-in account. */
  @AuthThrottle()
  @Post('contact-verification/request')
  @HttpCode(HttpStatus.ACCEPTED)
  requestVerification(
    @CurrentAuth() auth: Authenticated,
    @Body() body: OtpRequestDto,
  ): Promise<OtpChallengeResponse> {
    return this.auth.requestContactVerification(auth, body);
  }

  @AuthThrottle()
  @Post('contact-verification/confirm')
  @HttpCode(HttpStatus.OK)
  confirmVerification(
    @CurrentAuth() auth: Authenticated,
    @Body() body: ContactVerificationConfirmDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<UserProfile> {
    return this.auth.confirmContactVerification(auth, body, meta);
  }

  /** Changes the password and signs out the other devices. */
  @AuthThrottle()
  @Put('password')
  @HttpCode(HttpStatus.OK)
  changePassword(
    @CurrentAuth() auth: Authenticated,
    @Body() body: ChangePasswordDto,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ closedSessions: number }> {
    return this.auth.changePassword(auth, body, meta);
  }

  /** The devices and browsers signed in to this account. */
  @Get('sessions')
  async listSessions(@CurrentAuth() auth: Authenticated): Promise<AccountSessionsResponse> {
    return {
      hasPassword: auth.user.passwordHash !== null,
      sessions: await this.sessions.listActive(auth.user.id, auth.session.id),
    };
  }

  /** Signs out every device except this one. */
  @Post('sessions/close-others')
  @HttpCode(HttpStatus.OK)
  async closeOtherSessions(
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<{ closedSessions: number }> {
    const closedSessions = await this.sessions.revokeOthers(
      auth.user.id,
      auth.session.id,
      'closed_by_user',
    );
    await this.audit.record({
      action: 'auth.sessions_closed',
      actorUserId: auth.user.id,
      ip: meta.ip,
      metadata: { closedSessions },
    });
    return { closedSessions };
  }

  /** Signs out one device of this account. */
  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async closeSession(
    @CurrentAuth() auth: Authenticated,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    if (id === auth.session.id) {
      throw ApiException.conflict('Use sign out to close this session', 'RELOAD_AND_RETRY');
    }
    const closed = await this.sessions.revokeOwn(auth.user.id, id, 'closed_by_user');
    if (!closed) throw new ApiException('NOT_FOUND', 'Session not found', HttpStatus.NOT_FOUND);
    await this.audit.record({
      action: 'auth.session_closed',
      actorUserId: auth.user.id,
      targetType: 'session',
      targetId: id,
      ip: meta.ip,
    });
  }
}
