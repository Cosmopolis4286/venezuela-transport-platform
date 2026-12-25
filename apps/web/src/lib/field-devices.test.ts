import type { FieldDevice } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { countByStatus, daysSince, filterDevices, groupByPerson, isStale } from './field-devices';

const now = new Date('2026-12-24T12:00:00Z');
const phone = (id: string, user: string, status: FieldDevice['status'], lastSeenAt: string) =>
  ({
    id,
    user: { id: user, name: user === 'u1' ? 'José Núñez' : user === 'u2' ? 'Ana Pérez' : null },
    label: null,
    status,
    firstSeenAt: '2026-01-01T00:00:00Z',
    lastSeenAt,
    decidedAt: null,
  }) as FieldDevice;

const list = [
  phone('a', 'u1', 'trusted', '2026-12-20T00:00:00Z'),
  phone('b', 'u1', 'trusted', '2026-10-01T00:00:00Z'),
  phone('c', 'u2', 'pending', '2026-12-23T00:00:00Z'),
  phone('d', 'u3', 'revoked', '2026-12-01T00:00:00Z'),
];

describe('devices', () => {
  it('counts by status', () => {
    expect(countByStatus(list)).toEqual({ trusted: 2, pending: 1, revoked: 1 });
  });
  it('flags only old trusted phones as stale', () => {
    expect(daysSince('2026-12-14T12:00:00Z', now)).toBe(10);
    expect(isStale(list[1], now)).toBe(true);
    expect(isStale(list[0], now)).toBe(false);
    expect(isStale(phone('x', 'u1', 'revoked', '2026-01-01T00:00:00Z'), now)).toBe(false);
  });
  it('groups by person with who waits first, newest phone first', () => {
    const people = groupByPerson(list);
    expect(people.map((p) => p.name)).toEqual(['Ana Pérez', 'José Núñez', 'Sin nombre']);
    expect(people[1].devices.map((d) => d.id)).toEqual(['a', 'b']);
  });
  it('filters by status and by name ignoring accents', () => {
    expect(filterDevices(list, { status: 'pending', q: '' }).map((d) => d.id)).toEqual(['c']);
    expect(filterDevices(list, { status: null, q: 'jose nunez' }).map((d) => d.id)).toEqual([
      'a',
      'b',
    ]);
    expect(filterDevices(list, { status: null, q: 'zzz' })).toEqual([]);
  });
});
