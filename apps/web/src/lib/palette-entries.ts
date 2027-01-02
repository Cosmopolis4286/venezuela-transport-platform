import type { NavGroup } from '@/components/layout/dashboard-shell';

export interface PaletteEntry {
  href: string;
  label: string;
  /** What it sits under: "Finanzas › Cobros". */
  where: string;
  group: string;
}

/** Every page the menu can open, flattened with where it lives. */
export function paletteEntries(groups: readonly NavGroup[]): PaletteEntry[] {
  const out: PaletteEntry[] = [];
  for (const group of groups) {
    const groupLabel = group.label ?? '';
    for (const item of group.items) {
      if (item.children?.length) {
        for (const child of item.children) {
          out.push({
            href: child.href,
            label: child.label,
            where: [groupLabel, item.label].filter(Boolean).join(' › '),
            group: groupLabel || item.label,
          });
        }
      } else {
        out.push({
          href: item.href,
          label: item.label,
          where: groupLabel,
          group: groupLabel || 'General',
        });
      }
    }
  }
  return out;
}
