import type { OrganizationOverview } from '@vtp/shared-types';
import { ApiError, apiFetch } from '@/lib/server/api';

/**
 * The counts behind the organization's home, the first-steps list and the sidebar badges
 * (ADR-250). Null when the API does not answer: those places then simply show less.
 */
export async function organizationOverview(
  organizationId: string,
): Promise<OrganizationOverview | null> {
  try {
    return await apiFetch<OrganizationOverview>(
      `/organizations/${encodeURIComponent(organizationId)}/overview`,
    );
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
}
