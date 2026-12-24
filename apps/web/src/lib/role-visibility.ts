import { ORGANIZATION_ROLE_GROUPS, type OrganizationRole } from '@vtp/shared-types';

export interface VisibleRoleGroup {
  label: string;
  description: string;
  roles: { role: OrganizationRole; own: boolean }[];
}

/**
 * The structure of positions a person may read about: their own level and the ones below it,
 * never the levels above (what a director can do is not for a ticket agent to browse). Within a
 * level only the person's own positions are listed when they are not at the top of the structure.
 */
export function visibleRoleGroups(own: readonly OrganizationRole[]): VisibleRoleGroup[] {
  const levelOf = (role: OrganizationRole) =>
    ORGANIZATION_ROLE_GROUPS.findIndex((group) =>
      (group.roles as readonly string[]).includes(role),
    );
  const levels = own.map(levelOf).filter((level) => level >= 0);
  if (levels.length === 0) return [];
  const top = Math.min(...levels);
  return ORGANIZATION_ROLE_GROUPS.flatMap((group, index) => {
    if (index < top) return [];
    return [
      {
        label: group.label,
        description: group.description,
        roles: group.roles.map((role) => ({ role, own: own.includes(role) })),
      },
    ];
  });
}
