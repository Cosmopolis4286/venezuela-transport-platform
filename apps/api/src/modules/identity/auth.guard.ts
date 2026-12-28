import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppConfigService } from '../../config/app-config.service.js';
import { ApiException } from '../../common/errors/api.exception.js';
import { ALLOW_MFA_PENDING, IS_PUBLIC, type AuthenticatedRequest } from './auth.decorators.js';
import { SessionsService } from './sessions.service.js';

/**
 * Registered globally: routes are private unless marked @Public().
 * Missing token → 401 UNAUTHORIZED; invalid or expired token → 401 SESSION_EXPIRED (refresh).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly config: AppConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const match = /^Bearer\s+(\S+)$/i.exec(request.get('authorization') ?? '');
    if (!match) throw new UnauthorizedException('Authentication required');

    const auth = await this.sessions.authenticate(match[1]!);
    if (!auth) throw ApiException.sessionExpired();
    // A session of an account with two-step verification is limited until it passes it (ADR-352).
    if (auth.user.mfaEnabledAt && !auth.session.mfaVerifiedAt) {
      const allowed = this.reflector.getAllAndOverride<boolean>(ALLOW_MFA_PENDING, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (!allowed) {
        throw new ApiException(
          'FORBIDDEN',
          'Two-step verification is required',
          HttpStatus.FORBIDDEN,
          'MFA_REQUIRED',
        );
      }
    }
    // Platform staff must have it on (ADR-360): until then only what turns it on is open.
    if (
      this.config.get('MFA_REQUIRED_FOR_STAFF') &&
      this.config.get('MFA_ENCRYPTION_KEY') !== '' &&
      auth.user.platformRole &&
      !auth.user.mfaEnabledAt
    ) {
      const allowed = this.reflector.getAllAndOverride<boolean>(ALLOW_MFA_PENDING, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (!allowed) {
        throw new ApiException(
          'FORBIDDEN',
          'Platform staff must turn on two-step verification first',
          HttpStatus.FORBIDDEN,
          'MFA_SETUP_REQUIRED',
        );
      }
    }
    request.auth = auth;
    return true;
  }
}
