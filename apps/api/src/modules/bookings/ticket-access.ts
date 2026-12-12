import type { OrganizationRole } from '@vtp/shared-types';

/**
 * Drivers may only read or validate tickets for trips assigned to their own account.
 * Other roles with tickets.validate (inspectors, supervisors, owners and admins) retain
 * organization-wide access according to their permission.
 */
export function canAccessTripTicketData(
  role: OrganizationRole,
  tripDriverUserId: string | null,
  actorUserId: string,
): boolean {
  return role !== 'driver' || tripDriverUserId === actorUserId;
}
