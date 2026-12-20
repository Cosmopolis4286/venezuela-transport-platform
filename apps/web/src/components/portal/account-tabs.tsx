'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/portal/account', label: 'Perfil' },
  { href: '/portal/account/security', label: 'Seguridad' },
  { href: '/portal/account/notifications', label: 'Avisos' },
  { href: '/portal/account/privacy', label: 'Privacidad' },
] as const;

/** Sections of "Mi cuenta": real pages, so each has its own address and back button. */
export function AccountTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Secciones de mi cuenta" className="-mx-1 overflow-x-auto px-1">
      <ul className="flex w-max min-w-full gap-1 border-b">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-block border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
                  active
                    ? 'border-navy text-navy'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
