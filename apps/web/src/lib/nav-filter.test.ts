import { describe, expect, it } from 'vitest';
import type { NavGroup } from '../components/layout/dashboard-shell';
import { badgeOf, countLeaves, filterNav, foldText } from './nav-filter';

const groups: NavGroup[] = [
  { items: [{ href: '/admin', label: 'Resumen', exact: true }] },
  {
    label: 'Gestión',
    items: [
      {
        href: '/admin/payments',
        label: 'Dinero',
        children: [
          { href: '/admin/payments', label: 'Pagos' },
          { href: '/admin/refunds', label: 'Reembolsos', badge: 3 },
          { href: '/admin/fiscal', label: 'Facturación', section: 'Fiscal' },
        ],
      },
      { href: '/admin/metrics', label: 'Métricas' },
    ],
  },
];

describe('foldText', () => {
  it('ignores case and accents', () => {
    expect(foldText('  Facturación ')).toBe('facturacion');
  });
});

describe('filterNav', () => {
  it('returns the menu as it is when nothing is typed', () => {
    expect(filterNav(groups, '')).toBe(groups);
    expect(filterNav(groups, '   ')).toBe(groups);
  });

  it('finds a page without typing its accents and keeps only that page', () => {
    const result = filterNav(groups, 'facturacion');
    expect(result).toHaveLength(1);
    expect(result[0]!.items).toHaveLength(1);
    expect(result[0]!.items[0]!.children!.map((c) => c.label)).toEqual(['Facturación']);
  });

  it('matches the name of the submenu, so "dinero" shows all its pages', () => {
    const result = filterNav(groups, 'dinero');
    expect(result[0]!.items[0]!.children).toHaveLength(3);
  });

  it('needs every word, in any order, across group, submenu, heading and page', () => {
    expect(filterNav(groups, 'dinero pagos')[0]!.items[0]!.children!.map((c) => c.label)).toEqual([
      'Pagos',
    ]);
    expect(filterNav(groups, 'fiscal gestion')[0]!.items[0]!.children!.map((c) => c.label)).toEqual(
      ['Facturación'],
    );
  });

  it('finds plain links and drops what does not match', () => {
    expect(filterNav(groups, 'metricas')[0]!.items.map((i) => i.label)).toEqual(['Métricas']);
    expect(filterNav(groups, 'zzz')).toEqual([]);
  });

  it('does not change the original menu', () => {
    filterNav(groups, 'pagos');
    expect(groups[1]!.items[0]!.children).toHaveLength(3);
  });
});

describe('countLeaves and badgeOf', () => {
  it('counts pages, a submenu once per page', () => {
    expect(countLeaves(groups)).toBe(5);
  });

  it('adds up the badges of a submenu and reads a link badge', () => {
    expect(badgeOf(groups[1]!.items[0]!)).toBe(3);
    expect(badgeOf({ href: '/x', label: 'X', badge: 2 })).toBe(2);
    expect(badgeOf(groups[1]!.items[1]!)).toBe(0);
  });
});
