import {
  ORGANIZATION_ROLES,
  ROLE_PERMISSIONS,
  ROLES_BY_ORGANIZATION_TYPE,
  roleUsesPortal,
  type Organization,
  type OrganizationMembershipSummary,
  type OrganizationOverview,
  type OrganizationRole,
} from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { badgeOf } from './nav-filter';
import { organizationNavGroups, portalKindOf, portalNav, portalNavGroups } from './portal-menu';

const membership = (role: OrganizationRole, type: Organization['type'] = 'bus_company') =>
  ({
    organization: { id: 'org', type } as Organization,
    role,
    permissions: [...ROLE_PERMISSIONS[role]],
  }) as OrganizationMembershipSummary;

const links = (role: OrganizationRole, type?: Organization['type']) =>
  organizationNavGroups(membership(role, type)).flatMap((group) =>
    group.items.flatMap((item) => [
      item.href,
      ...('children' in item ? item.children!.map((c) => c.href) : []),
    ]),
  );

describe('portalKindOf', () => {
  it('an office role or an invitation is an operator, even for a driver', () => {
    expect(portalKindOf(['owner'], false, roleUsesPortal)).toBe('operator');
    expect(portalKindOf(['driver', 'dispatcher'], false, roleUsesPortal)).toBe('operator');
    expect(portalKindOf([], true, roleUsesPortal)).toBe('operator');
  });
  it('a driver-only member is a driver, and nobody else is a passenger', () => {
    expect(portalKindOf(['driver'], false, roleUsesPortal)).toBe('driver');
    expect(portalKindOf([], false, roleUsesPortal)).toBe('passenger');
  });
});

describe('portalNav', () => {
  it('only operators see organizations; only drivers see their departures', () => {
    const labels = (kind: Parameters<typeof portalNav>[0]) => portalNav(kind).map((l) => l.label);
    expect(labels('operator')).toContain('Mis organizaciones');
    expect(labels('driver')).not.toContain('Mis organizaciones');
    expect(labels('driver')).toContain('Mis salidas');
    expect(labels('passenger')).not.toContain('Mis salidas');
    expect(labels('passenger')).not.toContain('Mis organizaciones');
    // Everyone can travel, so everyone can wait for a seat and book tourism.
    for (const kind of ['operator', 'driver', 'passenger'] as const) {
      expect(labels(kind)).toContain('Mi lista de espera');
      expect(labels(kind)).toContain('Reservas de turismo');
    }
    for (const kind of ['operator', 'driver', 'passenger'] as const) {
      expect(labels(kind)).toContain('Mi cuenta');
    }
  });
});

describe('portalNavGroups', () => {
  it('gives every kind of person labelled blocks with the same pages as the flat list', () => {
    for (const kind of ['operator', 'driver', 'passenger'] as const) {
      const groups = portalNavGroups(kind);
      expect(groups.flatMap((g) => g.items.map((i) => i.href))).toEqual(
        portalNav(kind).map((i) => i.href),
      );
      expect(groups.some((g) => g.label === 'Mi cuenta')).toBe(true);
    }
  });
  it('a driver finds the driving pages under their own heading', () => {
    const driving = portalNavGroups('driver').find((g) => g.label === 'Conducir');
    expect(driving?.items.map((i) => i.label)).toEqual([
      'Mis salidas',
      'Mi localidad no está',
      'Mi ganancia',
    ]);
  });
});

describe('organizationNavGroups', () => {
  it('gives the team, routes, rates and seat maps their own pages, and badges from the overview', () => {
    const owner = links('owner', 'bus_company');
    for (const page of ['team', 'routes', 'seat-layouts', 'exchange-rates']) {
      expect(owner).toContain(`/portal/organizations/org/${page}`);
    }
    expect(links('owner', 'moto_line')).not.toContain('/portal/organizations/org/seat-layouts');
    const badges = organizationNavGroups(membership('owner', 'bus_company'), {
      routes: { total: 1, active: 1, schedules: 1 },
      vehicles: { active: 3, stopped: 2 },
      seatLayouts: 1,
      members: 2,
      drivers: 1,
      pendingInvitations: 4,
      documentsMissing: 1,
    })
      .flatMap((group) => group.items)
      .filter((item) => badgeOf(item) > 0)
      .map((item) => [item.label, badgeOf(item)]);
    // Documents sit inside «Configuración»: its count adds up what waits in it.
    expect(badges).toEqual([
      ['Flota', 2],
      ['Equipo', 4],
      ['Configuración', 1],
    ]);
  });
  it('keeps the set-up behind «Configuración» and names the cash pages apart', () => {
    const groups = organizationNavGroups(membership('owner', 'bus_company'));
    const settings = groups.flatMap((g) => g.items).find((i) => i.label === 'Configuración');
    expect(settings?.children?.map((c) => c.label)).toEqual([
      'Documentos',
      'Identidad comercial',
      'Terminales',
      'Teléfonos de conductores',
      'Tasas de cambio',
    ]);
    const finance = groups.flatMap((g) => g.items).find((i) => i.label === 'Finanzas');
    expect(finance?.children?.map((c) => c.label)).toEqual([
      'Cobros',
      'Liquidaciones',
      'Reportes',
      'Caja por viaje',
      'Caja por carro y día',
      'Rentabilidad por salida',
    ]);
  });
  it('shows each role only what its permissions open', () => {
    expect(links('ticket_agent')).not.toContain('/portal/organizations/org/vehicles');
    expect(links('accountant')).not.toContain('/portal/organizations/org/dispatch');
    expect(links('accountant')).toContain('/portal/organizations/org/settlement');
    expect(links('dispatcher')).toContain('/portal/organizations/org/dispatch');
    expect(links('dispatcher')).toContain('/portal/organizations/org/vehicles');
    expect(links('dispatcher')).not.toContain('/portal/organizations/org/payments');
    expect(links('owner')).toContain('/portal/organizations/org/terminal-links');
    expect(links('owner')).toContain('/portal/organizations/org/brand');
    expect(links('dispatcher')).not.toContain('/portal/organizations/org/brand');
    expect(links('admin')).toContain('/portal/organizations/org/vehicles');
  });
  it('every role keeps help and nobody sees a page its role cannot use', () => {
    for (const role of ORGANIZATION_ROLES) {
      if (!ROLES_BY_ORGANIZATION_TYPE.bus_company.includes(role)) continue;
      const open = links(role);
      expect(open).toContain('/portal/organizations/org/help');
      if (!ROLE_PERMISSIONS[role].includes('finance.view')) {
        expect(open).not.toContain('/portal/organizations/org/payments');
      }
      if (!ROLE_PERMISSIONS[role].includes('operations.dispatch')) {
        expect(open).not.toContain('/portal/organizations/org/dispatch');
      }
    }
  });
});

describe('organizationNavGroups for on-demand lines', () => {
  it('a taxi or moto line starts «Operación» with its request board', () => {
    for (const type of ['taxi_line', 'moto_line'] as const) {
      const first = organizationNavGroups(membership('owner', type))[1]!.items[0]!;
      expect(first.href).toBe('/portal/organizations/org/taxi');
    }
    const bus = organizationNavGroups(membership('owner', 'bus_company'))[1]!.items[0]!;
    expect(bus.href).not.toMatch(/\/taxi$/);
  });
  it('hides scheduled departures, dispatch and parcels until the line has a route', () => {
    const hrefs = (routes: number) =>
      organizationNavGroups(membership('owner', 'moto_line'), {
        routes: { total: routes, active: routes, schedules: routes },
        vehicles: { active: 1, stopped: 0 },
      } as OrganizationOverview).flatMap((g) =>
        g.items.flatMap((i) => [
          i.href,
          ...('children' in i ? i.children!.map((c) => c.href) : []),
        ]),
      );
    const without = hrefs(0);
    expect(without).not.toContain('/portal/organizations/org/dispatch');
    expect(without).not.toContain('/portal/organizations/org/parcels');
    expect(without).toContain('/portal/organizations/org/routes');
    expect(hrefs(1)).toContain('/portal/organizations/org/dispatch');
  });
});
