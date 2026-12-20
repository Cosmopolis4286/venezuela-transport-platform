import 'server-only';
import {
  roleUsesPortal,
  type OrganizationMembershipSummary,
  type ReceivedInvitation,
} from '@vtp/shared-types';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { apiFetch } from './api';
import { getCurrentUser } from './session';

/**
 * Whether the signed-in person works with an operator's portal: a member of an organization with
 * a desk role (not only a driver, who works in the app) or someone with an invitation to answer.
 * Passengers, independent drivers and platform staff without an organization are not operators:
 * they get their account area, never the operator portal. The API enforces the real access on
 * every call; this keeps pages and menus from opening to people the portal is not for.
 */
export const isOperator = cache(async (): Promise<boolean> => {
  const [memberships, invitations] = await Promise.all([
    apiFetch<OrganizationMembershipSummary[]>('/me/organizations'),
    apiFetch<ReceivedInvitation[]>('/me/invitations'),
  ]);
  return memberships.some((m) => roleUsesPortal(m.role)) || invitations.length > 0;
});

/** For operator-only pages: anyone else goes to their account. */
export async function requireOperator(): Promise<void> {
  await getCurrentUser();
  if (!(await isOperator())) redirect('/portal/account');
}
