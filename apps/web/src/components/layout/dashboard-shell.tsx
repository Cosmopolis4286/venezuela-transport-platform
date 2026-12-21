'use client';

import {
  Banknote,
  Building2,
  Bus,
  CarTaxiFront,
  ChartColumn,
  ChevronDown,
  ClipboardList,
  ChevronRight,
  Globe,
  House,
  CircleHelp,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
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
import { readCrumb, subscribeCrumb } from '@/components/layout/crumb';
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
  parcels: Package,
  fleet: Bus,
  sales: Banknote,
  tickets: Ticket,
  problems: TriangleAlert,
  settings: Settings,
  globe: Globe,
  help: CircleHelp,
} as const;
export type NavIconName = keyof typeof ICONS | (string & {});

/** A page inside a submenu. */
export interface NavLeaf {
  href: string;
  label: string;
  /** Active only on this exact path. */
  exact?: boolean;
}

export interface NavItem extends NavLeaf {
  icon?: NavIconName;
  /** Other path prefixes that also mark this item as the current section. */
  alsoFor?: string[];
  /** A submenu: the item then opens and closes it instead of linking. */
  children?: NavLeaf[];
}

/** A labelled block of the sidebar ("Operación", "Finanzas"…). */
export interface NavGroup {
  label?: string;
  items: NavItem[];
}

/** The icon a layout asked for by name; nothing for an unknown name. */
function NavIcon({ name, className }: { name: NavIconName | undefined; className?: string }) {
  if (!name || !(name in ICONS)) return null;
  const Icon: LucideIcon = ICONS[name as keyof typeof ICONS];
  return <Icon className={className} />;
}

const on = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

function leafActive(pathname: string, leaf: NavLeaf) {
  return leaf.exact ? pathname === leaf.href : on(pathname, leaf.href);
}

function itemActive(pathname: string, item: NavItem) {
  if (item.children?.length) return item.children.some((child) => leafActive(pathname, child));
  return leafActive(pathname, item) || !!item.alsoFor?.some((prefix) => on(pathname, prefix));
}

const ring =
  'focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-1 focus-visible:outline-none';

/** One link of the sidebar, with the accent bar of the current page. */
function NavLink({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
        ring,
        collapsed && 'justify-center px-0',
        active
          ? 'bg-primary/10 text-primary'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {active ? (
        <span className="absolute top-1.5 bottom-1.5 left-0 w-1 rounded-r-full bg-primary" />
      ) : null}
      <NavIcon name={item.icon} className="h-[18px] w-[18px] shrink-0" />
      {collapsed ? <span className="sr-only">{item.label}</span> : <span>{item.label}</span>}
    </Link>
  );
}

/** An entry with a submenu: a toggle with a chevron; open by default when a page inside is current. */
function NavParent({
  item,
  active,
  pathname,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const id = React.useId();
  const [openByUser, setOpenByUser] = React.useState<boolean | null>(null);
  const open = openByUser ?? active;
  const children = item.children ?? [];
  if (collapsed) {
    // Icons only: the entry goes to its first page.
    return (
      <NavLink
        item={{ ...item, href: children[0]?.href ?? item.href }}
        active={active}
        collapsed
        onNavigate={onNavigate}
      />
    );
  }
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpenByUser(!open)}
        className={cn(
          'relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors',
          ring,
          active && !open
            ? 'bg-primary/10 text-primary'
            : active
              ? 'text-foreground'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
      >
        {active && !open ? (
          <span className="absolute top-1.5 bottom-1.5 left-0 w-1 rounded-r-full bg-primary" />
        ) : null}
        <NavIcon
          name={item.icon}
          className={cn('h-[18px] w-[18px] shrink-0', active && 'text-primary')}
        />
        <span className="flex-1">{item.label}</span>
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 transition-transform duration-200', open && 'rotate-180')}
        />
      </button>
      <div
        id={id}
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-out',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <ul className="ml-[1.35rem] min-h-0 overflow-hidden border-l pl-2" inert={!open}>
          {children.map((child) => {
            const current = leafActive(pathname, child);
            return (
              <li key={child.href} className="first:mt-1 last:mb-1">
                <Link
                  href={child.href}
                  onClick={onNavigate}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    'relative flex items-center rounded-md px-3 py-1.5 text-sm transition-colors',
                    ring,
                    current
                      ? 'bg-primary/10 font-medium text-primary'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {current ? (
                    <span className="absolute top-1.5 bottom-1.5 -left-[calc(0.5rem+1px)] w-0.5 rounded-full bg-primary" />
                  ) : null}
                  {child.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Nav({
  groups,
  collapsed = false,
  onNavigate,
}: {
  groups: NavGroup[];
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-5" aria-label="Menú principal">
      {groups.map((group, index) => (
        <div key={group.label ?? index} className="flex flex-col gap-0.5">
          {group.label ? (
            collapsed ? (
              <span className="mx-3 mb-1 h-px bg-border" aria-hidden="true" />
            ) : (
              <p className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground/80 uppercase">
                {group.label}
              </p>
            )
          ) : null}
          {group.items.map((item) => {
            const active = itemActive(pathname, item);
            return item.children?.length ? (
              <NavParent
                key={item.label}
                item={item}
                active={active}
                pathname={pathname}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            ) : (
              <NavLink
                key={item.href}
                item={item}
                active={active}
                collapsed={collapsed}
                onNavigate={onNavigate}
              />
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** Who or what the panel is about: a tile with the initial, the name and a line of context. */
function Context({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-bold text-primary">
        {title.trim()[0]?.toUpperCase() ?? '·'}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-navy dark:text-foreground">
          {title}
        </span>
        {subtitle ? (
          <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
        ) : null}
      </span>
    </div>
  );
}

const COLLAPSE_KEY = 'vtp:sidebar-collapsed';
const collapseListeners = new Set<() => void>();

function subscribeCollapsed(listener: () => void) {
  collapseListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    collapseListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return collapsedFallback; // Storage blocked: remembered only until the page reloads.
  }
}

let collapsedFallback = false;
function writeCollapsed(value: boolean) {
  try {
    window.localStorage.setItem(COLLAPSE_KEY, value ? '1' : '0');
  } catch {
    collapsedFallback = value;
  }
  collapseListeners.forEach((listener) => listener());
}

interface Crumb {
  label: string;
  href?: string;
}

/** "Group › Page" of the current path, from the same menu the sidebar draws; empty off the menu. */
function crumbsFor(pathname: string, groups: NavGroup[], homeHref: string): Crumb[] {
  for (const group of groups) {
    for (const item of group.items) {
      if (item.children?.length) {
        const leaf = item.children.find((child) => leafActive(pathname, child));
        if (leaf) {
          return [{ label: item.label }, { label: leaf.label, href: leaf.href }];
        }
      } else if (itemActive(pathname, item)) {
        // The panel's own home is the root crumb already.
        return item.href === homeHref ? [] : [{ label: item.label, href: item.href }];
      }
    }
  }
  return [];
}

/**
 * VenRuta's panel layout: a sticky sidebar (brand, context card, labelled groups with submenus,
 * user card) that can shrink to icons, a top bar with the menu button on phones, and the page on
 * the right. The server fills `topBar` (search, alerts, user menu) and `sidebarFooter` (only the
 * phone drawer shows it: on wide screens the user menu holds the account), so no function crosses
 * to the client.
 * Give `groups` for labelled blocks and submenus, or `items` for a flat list.
 */
export function DashboardShell({
  homeHref,
  homeLabel,
  backHref = '/es',
  title,
  subtitle,
  items,
  groups,
  sidebarFooter,
  topBar,
  children,
  labels,
  brand,
  footer,
}: {
  homeHref: string;
  homeLabel: string;
  /** Where the top-bar back link goes (the public home by default). */
  backHref?: string;
  title: string;
  /** A line under the title: the role, the kind of organization. */
  subtitle?: string;
  items?: NavItem[];
  groups?: NavGroup[];
  sidebarFooter?: React.ReactNode;
  topBar?: React.ReactNode;
  children: React.ReactNode;
  labels: { openMenu: string; closeMenu: string; menu: string };
  brand?: SiteBrand;
  /** Under the page, inside the scrolling column. */
  footer?: React.ReactNode;
}) {
  const navGroups = groups ?? [{ items: items ?? [] }];
  const crumbs = crumbsFor(usePathname(), navGroups, homeHref);
  const tail = React.useSyncExternalStore(subscribeCrumb, readCrumb, () => null);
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

  // The wide sidebar can shrink to icons; the choice is remembered in this browser.
  const collapsed = React.useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  const toggle = () => writeCollapsed(!collapsed);

  return (
    <div className="flex flex-1 bg-muted/30">
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-background transition-[width] duration-200 lg:flex',
          collapsed ? 'w-[4.5rem]' : 'w-72',
        )}
      >
        <div className={cn('flex flex-col gap-3 p-4 pb-3', collapsed && 'items-center px-2')}>
          <BrandLogo href={homeHref} showText={!collapsed} brand={brand} />
          {collapsed ? null : <Context title={title} subtitle={subtitle} />}
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto px-3 py-2', collapsed && 'px-2')}>
          <Nav groups={navGroups} collapsed={collapsed} />
        </div>
        <div className="flex flex-col gap-3 border-t p-3">
          <button
            type="button"
            onClick={toggle}
            aria-pressed={collapsed}
            aria-label={collapsed ? 'Expandir el menú' : 'Contraer el menú'}
            title={collapsed ? 'Expandir el menú' : 'Contraer el menú'}
            className={cn(
              'flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
              ring,
              collapsed && 'justify-center px-0',
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" />
                Contraer menú
              </>
            )}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="rounded-lg p-2 hover:bg-muted lg:hidden"
              onClick={() => setOpenAt(pathname)}
              aria-label={labels.openMenu}
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav aria-label="Dónde estás" className="flex min-w-0 items-center gap-1 text-sm">
              <Link
                href={homeHref}
                className="flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-current={crumbs.length === 0 && !tail ? 'page' : undefined}
              >
                <House className="h-4 w-4" aria-hidden />
                <span className={cn(crumbs.length > 0 && 'hidden sm:inline')}>{title}</span>
              </Link>
              {[...crumbs, ...(tail ? [{ label: tail }] : [])].map((crumb: Crumb, index, all) => {
                const last = index === all.length - 1;
                return (
                  <React.Fragment key={`${crumb.label}${index}`}>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" />
                    {crumb.href && !last ? (
                      <Link
                        href={crumb.href}
                        className="truncate rounded-md px-1.5 py-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        className={cn(
                          'truncate px-1.5 py-1',
                          last ? 'font-semibold text-foreground' : 'text-muted-foreground',
                        )}
                        aria-current={last ? 'page' : undefined}
                      >
                        {crumb.label}
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={backHref}
              hrefLang={backHref === '/es' ? 'es' : undefined}
              className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:flex"
            >
              <Globe className="h-4 w-4" aria-hidden />
              {homeLabel}
            </Link>
            {topBar}
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 lg:p-8">
          {children}
        </main>
        {footer}
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={close} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={labels.menu}
            className="absolute top-0 left-0 flex h-full w-80 max-w-[88%] flex-col bg-background shadow-xl"
          >
            <div className="flex items-center justify-between p-4 pb-3">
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
            <div className="px-4 pb-2">
              <Context title={title} subtitle={subtitle} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
              <Nav groups={navGroups} onNavigate={close} />
            </div>
            {sidebarFooter ? <div className="border-t p-3">{sidebarFooter}</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
