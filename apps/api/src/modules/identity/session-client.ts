import { ForbiddenException } from '@nestjs/common';
import type { AuthClient } from '@vtp/shared-types';
import type { AuthenticatedRequest } from './auth.decorators.js';

/**
 * Which app a session may use for a kind of route (ADR-073). A session belongs to the app that
 * created it (`sessions.client`): a passenger-app token must not open the admin panel's routes
 * even if its owner is also staff, and a leaked mobile token must not become a staff token.
 * - platform staff routes: the web panel only;
 * - organization routes: the web portal and the transport app (the passenger app has no such screens).
 */
export const PLATFORM_CLIENTS: readonly AuthClient[] = ['web'];
export const ORGANIZATION_CLIENTS: readonly AuthClient[] = ['web', 'transport'];

export function assertSessionClient(
  request: AuthenticatedRequest,
  allowed: readonly AuthClient[],
): void {
  const client = request.auth?.session.client;
  if (!client || !allowed.includes(client)) {
    throw new ForbiddenException('This app cannot use this feature');
  }
}
