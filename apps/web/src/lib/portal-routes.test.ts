import type { RouteSummary } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { countRoutes, filterRoutes, needsAttention, routeIssue } from './portal-routes';

const route = (extra: Partial<RouteSummary>): RouteSummary =>
  ({
    id: 'r',
    name: 'Caracas – Maturín',
    mode: 'bus',
    status: 'active',
    serviceNotice: null,
    origin: { city: 'Caracas' },
    destination: { city: 'Maturín' },
    stopCount: 2,
    scheduleCount: 3,
    ...extra,
  }) as RouteSummary;

describe('routes list', () => {
  it('explains what stops a route from selling', () => {
    expect(routeIssue(route({ serviceNotice: { reason: 'x', since: '' } }))).toMatch(
      /sin servicio/,
    );
    expect(routeIssue(route({ status: 'draft', scheduleCount: 0 }))).toMatch(/horario/);
    expect(routeIssue(route({ status: 'draft' }))).toMatch(/publícala/);
    expect(routeIssue(route({ scheduleCount: 0 }))).toMatch(/sin horarios/);
    expect(routeIssue(route({}))).toBeNull();
  });

  it('counts and flags attention', () => {
    const routes = [
      route({}),
      route({ status: 'draft', scheduleCount: 0 }),
      route({ status: 'inactive' }),
      route({ serviceNotice: { reason: 'x', since: '' } }),
    ];
    expect(countRoutes(routes)).toMatchObject({
      all: 4,
      active: 1,
      draft: 1,
      inactive: 1,
      attention: 2,
      schedules: 9,
    });
    expect(needsAttention(routes[1]!)).toBe(true);
    expect(needsAttention(routes[2]!)).toBe(false);
  });

  it('filters by status, attention and text without accents', () => {
    const routes = [
      route({ name: 'Caracas – Maturín' }),
      route({
        name: 'Valencia – Mérida',
        status: 'draft',
        scheduleCount: 0,
        destination: { city: 'Mérida' } as never,
      }),
    ];
    expect(filterRoutes(routes, 'draft', '')).toHaveLength(1);
    expect(filterRoutes(routes, 'attention', '')).toHaveLength(1);
    expect(filterRoutes(routes, 'all', 'merida')).toHaveLength(1);
    expect(filterRoutes(routes, 'all', 'zzz')).toHaveLength(0);
  });
});
