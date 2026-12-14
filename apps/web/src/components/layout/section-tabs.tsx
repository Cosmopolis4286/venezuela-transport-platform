'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

/**
 * The pages of the sidebar group the visitor is in, as a tab strip above the page. Shown only
 * when the group has more than one page the role can open and the current path belongs to it.
 */
export function SectionTabs({ groups }: { groups: { href: string; label: string }[][] }) {
  const pathname = usePathname();
  const on = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const items = groups.find((group) => group.some((item) => on(item.href)));
  if (!items || items.length < 2) return null;
  return (
    <nav
      aria-label="Secciones del grupo"
      className="-mx-1 flex gap-1 overflow-x-auto rounded-lg border bg-background p-1"
    >
      {items.map((item) => {
        const active = on(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
              active
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
