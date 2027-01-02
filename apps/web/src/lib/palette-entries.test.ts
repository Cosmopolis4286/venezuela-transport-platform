import { describe, expect, it } from 'vitest';
import type { NavGroup } from '../components/layout/dashboard-shell';
import { paletteEntries } from './palette-entries';

const groups: NavGroup[] = [
  { items: [{ href: '/o', label: 'Resumen', exact: true }] },
  {
    label: 'Finanzas',
    items: [
      {
        href: '/o/payments',
        label: 'Finanzas',
        children: [
          { href: '/o/payments', label: 'Cobros' },
          { href: '/o/reports', label: 'Reportes' },
        ],
      },
    ],
  },
  { label: 'Organización', items: [{ href: '/o/team', label: 'Equipo' }] },
];

describe('paletteEntries', () => {
  it('lists every page with where it lives', () => {
    expect(paletteEntries(groups)).toEqual([
      { href: '/o', label: 'Resumen', where: '', group: 'General' },
      { href: '/o/payments', label: 'Cobros', where: 'Finanzas › Finanzas', group: 'Finanzas' },
      { href: '/o/reports', label: 'Reportes', where: 'Finanzas › Finanzas', group: 'Finanzas' },
      { href: '/o/team', label: 'Equipo', where: 'Organización', group: 'Organización' },
    ]);
  });

  it('is empty for an empty menu', () => {
    expect(paletteEntries([])).toEqual([]);
  });
});
