import 'server-only';
import { cache } from 'react';
import { userHasPermission, type PlatformPermission, type UserProfile } from '@vtp/shared-types';
import { apiFetch } from './api';

export type Staff = Pick<UserProfile, 'platformRole' | 'platformPermissions'>;

/** What waits for a decision of this role, counted from the same lists the admin home shows. */
export interface PendingCounts {
  organizations: number;
  applications: number;
  renewals: number;
  photos: number;
  refunds: number;
}

/**
 * Counts for the bell and for the badges of the sidebar. One read per request however many parts
 * of the page ask (`cache`, keyed by the user object of the request). A failing list counts zero:
 * a badge never breaks the page, and the API checks the permission of every list again.
 */
export const pendingCounts = cache(async (user: Staff): Promise<PendingCounts> => {
  const can = (permission: PlatformPermission) => userHasPermission(user, permission);
  const count = async (allowed: boolean, path: string) => {
    if (!allowed) return 0;
    try {
      return (await apiFetch<unknown[]>(path)).length;
    } catch {
      return 0;
    }
  };
  const [organizations, applications, renewals, photos, refunds] = await Promise.all([
    count(can('organizations.view'), '/admin/organizations?status=pending_review'),
    count(can('applications.view'), '/admin/applications?status=submitted'),
    count(can('applications.review'), '/admin/document-renewals'),
    count(can('applications.review'), '/admin/driver-photos'),
    count(can('finance.manage'), '/admin/refunds'),
  ]);
  return { organizations, applications, renewals, photos, refunds };
});
