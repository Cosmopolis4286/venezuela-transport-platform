import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { platformRoleHasPermission, type PlatformPermission } from '@vtp/shared-types';
import type { AuthenticatedRequest } from './auth.decorators.js';
import { assertSessionClient, PLATFORM_CLIENTS } from './session-client.js';

const PLATFORM_PERMISSION_KEY = 'vtp:platformPermission';
/** Stands for "any platform role": for pages every staff member opens, each showing only its part. */
const STAFF = 'staff' as const;

/**
 * Platform staff routes: the caller's platform role (read from the database on every request by
 * the AuthGuard) must include the permission (PLATFORM_ROLE_PERMISSIONS in shared-types). The
 * route's permission wins over the controller's, so a controller can be stricter for writes and
 * a route can open reading to more roles.
 */
@Injectable()
export class PlatformPermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const permission = this.reflector.getAllAndOverride<
      PlatformPermission | typeof STAFF | undefined
    >(PLATFORM_PERMISSION_KEY, [context.getHandler(), context.getClass()]);
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const role = request.auth?.user.platformRole;
    if (permission === STAFF) {
      if (!role) throw new ForbiddenException('Platform staff only');
      assertSessionClient(request, PLATFORM_CLIENTS);
      return true;
    }
    // No permission set by mistake: nobody but platform admins gets through.
    if (!(permission ? platformRoleHasPermission(role, permission) : role === 'admin')) {
      throw new ForbiddenException('Platform staff only');
    }
    assertSessionClient(request, PLATFORM_CLIENTS);
    return true;
  }
}

/** Restricts a controller or route to platform staff whose role has `permission`. */
export const RequirePlatformPermission = (permission: PlatformPermission) =>
  applyDecorators(
    SetMetadata(PLATFORM_PERMISSION_KEY, permission),
    UseGuards(PlatformPermissionGuard),
  );

/** Restricts a route to any platform staff; the handler shows each role only what it may see. */
export const RequirePlatformStaff = () =>
  applyDecorators(SetMetadata(PLATFORM_PERMISSION_KEY, STAFF), UseGuards(PlatformPermissionGuard));
