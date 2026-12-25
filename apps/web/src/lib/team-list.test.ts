import type { OrganizationMember } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { filterMembers, memberName, roleCounts } from './team-list';

const m = (extra: Partial<OrganizationMember>): OrganizationMember =>
  ({
    userId: 'u',
    firstName: null,
    lastName: null,
    email: null,
    phone: null,
    role: 'driver',
    ...extra,
  }) as OrganizationMember;
const label = (r: string) => (r === 'driver' ? 'Conductor' : 'Dueño');

describe('team list', () => {
  it('names a member by the best data it has', () => {
    expect(memberName(m({ firstName: 'Ana', lastName: 'Pérez' }))).toBe('Ana Pérez');
    expect(memberName(m({ email: 'a@x.com' }))).toBe('a@x.com');
    expect(memberName(m({}))).toBe('Sin nombre');
  });

  it('counts roles, largest first', () => {
    const counts = roleCounts([m({ role: 'owner' }), m({}), m({})]);
    expect(counts).toEqual([
      { role: 'driver', count: 2 },
      { role: 'owner', count: 1 },
    ]);
  });

  it('filters by text without accents and by role', () => {
    const members = [
      m({ userId: '1', firstName: 'José', role: 'driver' }),
      m({ userId: '2', firstName: 'Ana', role: 'owner' }),
    ];
    expect(filterMembers(members, 'jose', null, label)).toHaveLength(1);
    expect(filterMembers(members, 'conductor', null, label)).toHaveLength(1);
    expect(filterMembers(members, '', 'owner', label)).toHaveLength(1);
    expect(filterMembers(members, 'zzz', null, label)).toHaveLength(0);
  });
});
