import type { OrganizationRole } from '@vtp/shared-types';

/**
 * Drivers may access assigned trips. Unassigned open-frequency trips remain organization-wide
 * because multiple units serve the same departure and the first boarding identifies the driver.
 * Other roles with tickets.validate (inspectors, supervisors, owners and admins) retain
 * organization-wide access according to their permission.
 */
export function canAccessTripTicketData(
  role: OrganizationRole,
  tripDriverUserId: string | null,
  actorUserId: string,
  isOpenFrequency = false,
): boolean {
  return (
    role !== 'driver' ||
    tripDriverUserId === actorUserId ||
    (isOpenFrequency && tripDriverUserId === null)
  );
}
