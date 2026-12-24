import type { NavGroup, NavItem, NavLeaf } from '../components/layout/dashboard-shell';

/** Lower case with no accents, so "facturacion" finds "Facturación". */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** How many pages the menu has: a link counts one, a submenu counts its pages. */
export function countLeaves(groups: NavGroup[]): number {
  return groups.reduce(
    (total, group) =>
      total + group.items.reduce((sum, item) => sum + (item.children?.length || 1), 0),
    0,
  );
}

/** What is waiting inside an entry: its own badge, or the sum of its pages'. */
export function badgeOf(item: NavItem): number {
  if (item.children?.length) {
    return item.children.reduce((sum, child) => sum + (child.badge ?? 0), 0);
  }
  return item.badge ?? 0;
}

/**
 * The menu reduced to what matches what the person typed. Every word must appear in the page's
 * label, its heading inside the submenu, its group or its submenu ("dinero pagos" finds Pagos).
 * Permissions are already applied by the layouts, so a search can never reveal a page the role
 * cannot open. Nothing typed returns the menu as it is.
 */
export function filterNav(groups: NavGroup[], query: string): NavGroup[] {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  const matches = (...texts: (string | undefined)[]) => {
    const haystack = foldText(texts.filter(Boolean).join(' '));
    return words.every((word) => haystack.includes(word));
  };
  const result: NavGroup[] = [];
  for (const group of groups) {
    const items: NavItem[] = [];
    for (const item of group.items) {
      if (item.children?.length) {
        const children = item.children.filter((child: NavLeaf) =>
          matches(group.label, item.label, child.section, child.label),
        );
        if (children.length > 0) items.push({ ...item, children });
      } else if (matches(group.label, item.label)) {
        items.push(item);
      }
    }
    if (items.length > 0) result.push({ ...group, items });
  }
  return result;
}
