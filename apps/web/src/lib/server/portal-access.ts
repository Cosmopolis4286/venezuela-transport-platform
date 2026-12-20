import 'server-only';
import {
  roleUsesPortal,
  type OrganizationMembershipSummary,
  type ReceivedInvitation,
} from '@vtp/shared-types';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { portalKindOf, type PortalKind } from '../portal-menu';
import { apiFetch } from './api';
import { getCurrentUser } from './session';

/**
 * Which kind of person this is for the web portal (see `portalKindOf`): an operator, a driver or a
 * passenger. The API enforces the real access on every call; this keeps pages and menus to what
 * the person can use.
 */
export const portalKind = cache(async (): Promise<PortalKind> => {
  const [memberships, invitations] = await Promise.all([
    apiFetch<OrganizationMembershipSummary[]>('/me/organizations'),
    apiFetch<ReceivedInvitation[]>('/me/invitations'),
  ]);
  return portalKindOf(
    memberships.map((m) => m.role),
    invitations.length > 0,
    roleUsesPortal,
  );
});

export const isOperator = async (): Promise<boolean> => (await portalKind()) === 'operator';

/** For operator-only pages: anyone else goes to their own panel. */
export async function requireOperator(): Promise<void> {
  await getCurrentUser();
  if (!(await isOperator())) redirect('/portal');
}

/** For driver pages: anyone who does not drive for an organization goes to their panel. */
export async function requireDriver(): Promise<void> {
  await getCurrentUser();
  const kind = await portalKind();
  if (kind === 'passenger') redirect('/portal');
}
