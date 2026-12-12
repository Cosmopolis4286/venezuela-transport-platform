'use client';

import { ChevronRight, LogIn, Menu, Smartphone, Search, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { BrandLogo } from '@/components/layout/brand-logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface PublicHeaderLabels {
  search: string;
  app: string;
  portal: string;
  operator: string;
  menu: string;
  closeMenu: string;
  main: string;
  mobile: string;
}

/**
 * Sticky site header (VenRuta layout): brand, main links, language and portal on the right, and a
 * menu for phones. `languageSwitcher` is rendered by the server (it reads the URL on its own).
 */
export function PublicHeader({
  segment,
  labels,
  languageSwitcher,
}: {
  segment: string;
  labels: PublicHeaderLabels;
  languageSwitcher: React.ReactNode;
}) {
  // The menu belongs to the page it was opened on: navigating closes it.
  const [openAt, setOpenAt] = React.useState<string | null>(null);
  const pathname = usePathname();
  const open = openAt === pathname;
  const home = `/${segment}`;
  const links = [
    { href: home, label: labels.search, icon: Search, exact: true },
    { href: `${home}/app`, label: labels.app, icon: Smartphone, exact: false },
  ];
  const isActive = (link: (typeof links)[number]) =>
    link.exact
      ? pathname === link.href
      : pathname === link.href || pathname.startsWith(`${link.href}/`);

  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="container flex h-16 items-center justify-between gap-4">
        <BrandLogo href={home} />
        <nav className="hidden items-center gap-1 lg:flex" aria-label={labels.main}>
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive(link)
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <link.icon className="h-4 w-4" />
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-3 lg:flex">
          {languageSwitcher}
          <Button variant="ghost" size="sm" asChild>
            <Link href="/portal" hrefLang="es">
              <LogIn className="h-4 w-4" />
              {labels.portal}
            </Link>
          </Button>
          <Button variant="accent" size="sm" asChild>
            <Link href="/portal" hrefLang="es">
              {labels.operator}
            </Link>
          </Button>
        </div>
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-md text-foreground hover:bg-muted lg:hidden"
          onClick={() => setOpenAt(open ? null : pathname)}
          aria-label={open ? labels.closeMenu : labels.menu}
          aria-expanded={open}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open ? (
        <div className="border-t bg-background lg:hidden">
          <nav className="container flex flex-col py-4" aria-label={labels.mobile}>
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="flex items-center justify-between rounded-md px-3 py-3 text-sm font-medium text-foreground hover:bg-muted"
              >
                {link.label}
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            ))}
            <div className="mt-2 flex flex-col gap-3 border-t pt-4">
              {languageSwitcher}
              <Button variant="outline" asChild>
                <Link href="/portal" hrefLang="es">
                  <LogIn className="h-4 w-4" />
                  {labels.portal}
                </Link>
              </Button>
              <Button variant="accent" asChild>
                <Link href="/portal" hrefLang="es">
                  {labels.operator}
                </Link>
              </Button>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
