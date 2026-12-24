import { describe, expect, it } from 'vitest';
import { visibleRoleGroups } from './role-visibility';

const labels = (own: Parameters<typeof visibleRoleGroups>[0]) =>
  visibleRoleGroups(own).map((group) => group.label);

describe('visibleRoleGroups', () => {
  it('shows nothing to someone with no position', () => {
    expect(visibleRoleGroups([])).toEqual([]);
  });
  it('gives directors the whole structure', () => {
    expect(labels(['owner'])).toEqual(['Dirección', 'Coordinación y control', 'Atención y campo']);
  });
  it('hides the levels above from everyone else', () => {
    expect(labels(['dispatcher'])).toEqual(['Coordinación y control', 'Atención y campo']);
    expect(labels(['driver'])).toEqual(['Atención y campo']);
  });
  it('uses the highest level among several positions and marks the own ones', () => {
    const groups = visibleRoleGroups(['driver', 'accountant']);
    expect(groups.map((group) => group.label)).toEqual([
      'Coordinación y control',
      'Atención y campo',
    ]);
    const own = groups.flatMap((group) => group.roles.filter((r) => r.own).map((r) => r.role));
    expect(own.sort()).toEqual(['accountant', 'driver']);
  });
});
