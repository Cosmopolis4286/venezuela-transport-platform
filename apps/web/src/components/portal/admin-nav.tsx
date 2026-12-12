'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

/** Section links of the admin header; the current section is marked (no functions cross the boundary). */
export function AdminNav({ sections }: { sections: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <>
      {sections.map(({ href, label }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'rounded-md px-2 py-1 text-sm text-white/80 hover:bg-white/10 hover:text-white',
              active && 'bg-teal text-white hover:bg-teal',
            )}
          >
            {label}
          </Link>
        );
      })}
    </>
  );
}
