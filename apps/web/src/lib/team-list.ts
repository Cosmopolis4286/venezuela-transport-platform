import type { OrganizationMember, OrganizationRole } from '@vtp/shared-types';

export const memberName = (member: OrganizationMember) =>
  [member.firstName, member.lastName].filter(Boolean).join(' ') ||
  member.email ||
  member.phone ||
  'Sin nombre';

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** How many people hold each role, most numerous first (ties keep the roles' own order). */
export function roleCounts(members: readonly OrganizationMember[]) {
  const counts = new Map<OrganizationRole, number>();
  for (const member of members) counts.set(member.role, (counts.get(member.role) ?? 0) + 1);
  return [...counts.entries()]
    .map(([role, count]) => ({ role, count }))
    .sort((a, b) => b.count - a.count);
}

/** Members matching a text in their name, e-mail, phone or role label, and optionally one role. */
export function filterMembers(
  members: readonly OrganizationMember[],
  query: string,
  role: OrganizationRole | null,
  roleLabel: (role: OrganizationRole) => string,
) {
  const q = fold(query.trim());
  return members.filter((member) => {
    if (role && member.role !== role) return false;
    if (!q) return true;
    return fold(
      `${memberName(member)} ${member.email ?? ''} ${member.phone ?? ''} ${roleLabel(member.role)}`,
    ).includes(q);
  });
}
