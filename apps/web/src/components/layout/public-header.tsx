'use client';

import {
  Building2,
  Car,
  ChevronRight,
  User,
  MapPin,
  Menu,
  Route,
  Search,
  Smartphone,
  Store,
  Ticket,
  X,
} from 'lucide-react';
import type { SiteBrand } from '@vtp/shared-types';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { BrandLogo } from '@/components/layout/brand-logo';
import { NoticeBell } from '@/components/layout/notice-bell';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** One header entry: the admin chooses which exist, their order and their texts (ADR-116). */
export interface PublicHeaderLink {
  key: string;
  href: string;
  label: string;
}

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  search: Search,
  routes: Route,
  destinations: MapPin,
  companies: Building2,
  terminals: Store,
  taxi: Car,
  booking: Ticket,
  app: Smartphone,
};

export interface PublicHeaderLabels {
  signIn: string;
  /** Shown on the account button of a signed-in person with no name on file. */
  account: string;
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
  links: entries,
  labels,
  languageSwitcher,
  brand,
  account,
  accountMenu,
  accountList,
}: {
  segment: string;
  links: PublicHeaderLink[];
  labels: PublicHeaderLabels;
  languageSwitcher: React.ReactNode;
  brand?: SiteBrand;
  /** First name of the signed-in person (empty when unknown); null for a visitor. */
  account?: string | null;
  /** The account dropdown (server-rendered: it holds the sign-out form). */
  accountMenu?: React.ReactNode;
  /** The same account block for the phone menu. */
  accountList?: React.ReactNode;
}) {
  // The menu belongs to the page it was opened on: navigating closes it.
  const [openAt, setOpenAt] = React.useState<string | null>(null);
  const pathname = usePathname();
  const open = openAt === pathname;
  const home = `/${segment}`;
  // Signed in: the button shows the person's name and opens their panel.
  const signedIn = account !== undefined && account !== null;
  const entryHref = signedIn ? '/portal' : '/login';
  const entryLabel = signedIn ? account || labels.account : labels.signIn;
  const links = entries.map((entry) => ({
    ...entry,
    icon: ICONS[entry.key] ?? Search,
    exact: entry.href === home,
  }));
  const isActive = (link: (typeof links)[number]) =>
    link.exact
      ? pathname === link.href
      : pathname === link.href || pathname.startsWith(`${link.href}/`);

  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="container flex h-16 items-center justify-between gap-4">
        <BrandLogo href={home} brand={brand} />
        <nav className="hidden items-center gap-1 lg:flex" aria-label={labels.main}>
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium whitespace-nowrap transition-colors 2xl:px-3',
                isActive(link)
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <link.icon className="hidden h-4 w-4 2xl:block" />
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-3 lg:flex">
          {languageSwitcher}
          {signedIn && accountMenu ? (
            // Signed in: the bell and the account menu, as in the panels.
            <>
              <NoticeBell />
              {accountMenu}
            </>
          ) : (
            <Button variant="accent" size="sm" asChild>
              <Link href={entryHref} hrefLang="es">
                <User className="h-4 w-4 shrink-0" />
                <span className="max-w-[10rem] truncate">{entryLabel}</span>
              </Link>
            </Button>
          )}
        </div>
        <div className="flex items-center gap-1 lg:hidden">
          {signedIn && accountMenu ? <NoticeBell /> : null}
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
              {signedIn && accountList ? (
                accountList
              ) : (
                <Button variant="accent" asChild>
                  <Link href={entryHref} hrefLang="es">
                    <User className="h-4 w-4 shrink-0" />
                    <span className="truncate">{entryLabel}</span>
                  </Link>
                </Button>
              )}
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
