'use client';

import {
  Banknote,
  Building2,
  Bus,
  CarTaxiFront,
  ChartColumn,
  ChevronLeft,
  ClipboardList,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  ScanLine,
  Settings,
  Ticket,
  TriangleAlert,
  User,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { SiteBrand } from '@vtp/shared-types';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { BrandLogo } from '@/components/layout/brand-logo';
import { cn } from '@/lib/utils';

/** Icons a server layout can ask for by name (functions cannot cross to a Client Component). */
const ICONS = {
  dashboard: LayoutDashboard,
  organizations: Building2,
  account: User,
  operations: ScanLine,
  network: MapIcon,
  money: Wallet,
  people: Users,
  metrics: ChartColumn,
  trips: Bus,
  dispatch: ClipboardList,
  taxi: CarTaxiFront,
  fleet: Bus,
  sales: Banknote,
  tickets: Ticket,
  problems: TriangleAlert,
  settings: Settings,
} as const;
export type NavIconName = keyof typeof ICONS | (string & {});

export interface NavItem {
  href: string;
  label: string;
  icon?: NavIconName;
  /** Active only on this exact path (the section home). */
  exact?: boolean;
  /** Other path prefixes that also mark this item as the current section. */
  alsoFor?: string[];
}

function iconOf(name: NavIconName | undefined): LucideIcon | null {
  return name && name in ICONS ? ICONS[name as keyof typeof ICONS] : null;
}

function isActive(pathname: string, item: NavItem) {
  const on = (prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
  return (item.exact ? pathname === item.href : on(item.href)) || !!item.alsoFor?.some(on);
}

function Nav({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const active = isActive(pathname, item);
        const Icon = iconOf(item.icon);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
              active
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {Icon ? <Icon className={cn('h-4 w-4', active && 'text-primary')} /> : null}
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * VenRuta's panel layout: sticky sidebar with the brand, the section links and a user card; a top
 * bar with the menu button on phones; the page on the right. The server fills `sidebarFooter`
 * (user card, sign-out form) and `topBar` (user menu), so no function crosses to the client.
 */
export function DashboardShell({
  homeHref,
  homeLabel,
  backHref = '/es',
  title,
  items,
  sidebarFooter,
  topBar,
  children,
  labels,
  brand,
}: {
  homeHref: string;
  homeLabel: string;
  /** Where the top-bar back link goes (the public home by default). */
  backHref?: string;
  title: string;
  items: NavItem[];
  sidebarFooter?: React.ReactNode;
  topBar?: React.ReactNode;
  children: React.ReactNode;
  labels: { openMenu: string; closeMenu: string; menu: string };
  brand?: SiteBrand;
}) {
  // A drawer belongs to the page it was opened on: navigating closes it.
  const pathname = usePathname();
  const [openAt, setOpenAt] = React.useState<string | null>(null);
  const open = openAt === pathname;
  const close = () => setOpenAt(null);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenAt(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="flex flex-1 bg-muted/30">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r bg-background p-4 lg:flex">
        <BrandLogo href={homeHref} brand={brand} />
        <p className="px-1 text-xs font-medium tracking-wider text-muted-foreground uppercase">
          {title}
        </p>
        <Nav items={items} />
        {sidebarFooter ? <div className="mt-auto border-t pt-4">{sidebarFooter}</div> : null}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-lg p-2 hover:bg-muted lg:hidden"
              onClick={() => setOpenAt(pathname)}
              aria-label={labels.openMenu}
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              href={backHref}
              hrefLang={backHref === '/es' ? 'es' : undefined}
              className="hidden items-center gap-1 text-sm text-muted-foreground hover:text-foreground lg:flex"
            >
              <ChevronLeft className="h-4 w-4" />
              {homeLabel}
            </Link>
          </div>
          {topBar}
        </header>
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 lg:p-8">
          {children}
        </main>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={close} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={labels.menu}
            className="absolute top-0 left-0 flex h-full w-72 max-w-[85%] flex-col gap-4 overflow-y-auto bg-background p-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <BrandLogo href={homeHref} brand={brand} />
              <button
                type="button"
                className="rounded-lg p-2 hover:bg-muted"
                onClick={close}
                aria-label={labels.closeMenu}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <Nav items={items} onNavigate={close} />
            {sidebarFooter ? <div className="mt-auto border-t pt-4">{sidebarFooter}</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
