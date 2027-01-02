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
  MessagesSquare,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ScanLine,
  Search,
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
import { CommandPalette } from '@/components/layout/command-palette';
import { readCrumb, subscribeCrumb } from '@/components/layout/crumb';
import { NoticeBell } from '@/components/layout/notice-bell';
import { badgeOf, countLeaves, filterNav } from '@/lib/nav-filter';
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
  community: MessagesSquare,
  search: Search,
} as const;
export type NavIconName = keyof typeof ICONS | (string & {});

/** A page inside a submenu. */
export interface NavLeaf {
  href: string;
  label: string;
  /** Active only on this exact path. */
  exact?: boolean;
  /** Heading shown above this page inside a submenu, until the next page names another. */
  section?: string;
  /** How many things wait here (reviews, refunds…): a small count next to the label. */
  badge?: number;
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

/** From this many pages the menu gets a search box. */
const SEARCH_FROM = 9;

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

/** What waits inside an entry (pending reviews, refunds…), as a small orange count. */
function CountBadge({ count, className }: { count: number; className?: string }) {
  if (!count) return null;
  return (
    <span
      className={cn(
        'ml-auto flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-warning px-1 text-[10px] font-bold text-white',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
      <span className="sr-only"> pendientes</span>
    </span>
  );
}

/** The small heading that groups pages inside a long submenu. */
function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-3 pt-2.5 pb-0.5 text-[10px] font-semibold tracking-wider text-muted-foreground/70 uppercase">
      {children}
    </p>
  );
}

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
  const badge = badgeOf(item);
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
      {collapsed && badge ? (
        <span className="absolute top-1 right-2 h-2 w-2 rounded-full bg-warning" aria-hidden />
      ) : (
        <CountBadge count={badge} />
      )}
    </Link>
  );
}

/** The pages of a submenu, with the heading of each block of pages. */
function SubmenuPages({
  pages,
  pathname,
  onNavigate,
}: {
  pages: NavLeaf[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <>
      {pages.map((child, index) => {
        const current = leafActive(pathname, child);
        const heading = child.section && child.section !== pages[index - 1]?.section;
        return (
          <li key={child.href} className="first:mt-1 last:mb-1">
            {heading ? <SectionHeading>{child.section}</SectionHeading> : null}
            <Link
              href={child.href}
              onClick={onNavigate}
              aria-current={current ? 'page' : undefined}
              className={cn(
                'relative flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors',
                ring,
                current
                  ? 'bg-primary/10 font-medium text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {current ? (
                <span className="absolute top-1.5 bottom-1.5 -left-[calc(0.5rem+1px)] w-0.5 rounded-full bg-primary" />
              ) : null}
              <span className="min-w-0 flex-1">{child.label}</span>
              <CountBadge count={child.badge ?? 0} className="ml-0" />
            </Link>
          </li>
        );
      })}
    </>
  );
}

/**
 * An entry with a submenu. Wide: a toggle with a chevron that the sidebar opens one at a time.
 * Icons only: a click opens a floating list of its pages next to the icon, so no page of a group
 * is out of reach on a narrow screen.
 */
function NavParent({
  item,
  active,
  open,
  onToggle,
  pathname,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  open: boolean;
  onToggle: () => void;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const id = React.useId();
  const children = item.children ?? [];
  const badge = badgeOf(item);
  // The floating list belongs to the page it was opened on: navigating closes it.
  const [fly, setFly] = React.useState<{ at: string; top: number; left: number } | null>(null);
  const flyOpen = fly?.at === pathname;
  React.useEffect(() => {
    if (!flyOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFly(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flyOpen]);

  if (collapsed) {
    return (
      <div>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={flyOpen}
          aria-controls={id}
          title={item.label}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            setFly(flyOpen ? null : { at: pathname, top: box.top, left: box.right + 8 });
          }}
          className={cn(
            'relative flex w-full items-center justify-center rounded-lg py-2 text-sm font-medium transition-colors',
            ring,
            active
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          {active ? (
            <span className="absolute top-1.5 bottom-1.5 left-0 w-1 rounded-r-full bg-primary" />
          ) : null}
          <NavIcon name={item.icon} className="h-[18px] w-[18px] shrink-0" />
          <span className="sr-only">{item.label}</span>
          {badge ? (
            <span className="absolute top-1 right-2 h-2 w-2 rounded-full bg-warning" aria-hidden />
          ) : null}
        </button>
        {flyOpen ? (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setFly(null)} aria-hidden="true" />
            <div
              id={id}
              role="menu"
              aria-label={item.label}
              style={{ top: fly.top, left: fly.left }}
              className="fixed z-50 max-h-[80vh] w-64 overflow-y-auto rounded-xl border bg-background p-2 shadow-lg"
            >
              <p className="px-3 py-1.5 text-sm font-semibold text-navy dark:text-foreground">
                {item.label}
              </p>
              <ul>
                <SubmenuPages
                  pages={children}
                  pathname={pathname}
                  onNavigate={() => {
                    setFly(null);
                    onNavigate?.();
                  }}
                />
              </ul>
            </div>
          </>
        ) : null}
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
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
        {open ? null : <CountBadge count={badge} className="ml-0" />}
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
          <SubmenuPages pages={children} pathname={pathname} onNavigate={onNavigate} />
        </ul>
      </div>
    </div>
  );
}

/** Search box of a long menu: filters pages as you type; `/` jumps to it from anywhere. */
function MenuSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      // The wide sidebar and the phone drawer are both mounted at times: only the visible one.
      if (!input.current || input.current.offsetParent === null) return;
      event.preventDefault();
      input.current.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="relative mb-4">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        ref={input}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            onChange('');
            event.currentTarget.blur();
          }
        }}
        placeholder="Buscar en el menú"
        aria-label="Buscar en el menú"
        autoComplete="off"
        className={cn(
          'w-full rounded-lg border bg-muted/40 py-1.5 pr-3 pl-9 text-sm placeholder:text-muted-foreground',
          ring,
        )}
      />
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
  const [query, setQuery] = React.useState('');
  const searching = !collapsed && query.trim() !== '';
  const showSearch = !collapsed && countLeaves(groups) >= SEARCH_FROM;
  const shown = searching ? filterNav(groups, query) : groups;
  // One submenu open at a time, the one with the current page unless the person chose another
  // on this page: moving to another page goes back to the current one.
  const activeParent = groups
    .flatMap((group) => group.items)
    .find((item) => item.children?.length && itemActive(pathname, item))?.label;
  const [choice, setChoice] = React.useState<{ at: string; label: string | null } | null>(null);
  const openLabel = choice?.at === pathname ? choice.label : (activeParent ?? null);
  return (
    <div>
      {showSearch ? <MenuSearch value={query} onChange={setQuery} /> : null}
      <nav className="flex flex-col gap-5" aria-label="Menú principal">
        {searching && shown.length === 0 ? (
          <p className="px-3 text-sm text-muted-foreground" role="status">
            Nada coincide con «{query.trim()}».
          </p>
        ) : null}
        {shown.map((group, index) => (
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
                  open={searching || openLabel === item.label}
                  onToggle={() =>
                    setChoice({ at: pathname, label: openLabel === item.label ? null : item.label })
                  }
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
    </div>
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

/**
 * Wide screens (xl) show the full sidebar; between lg and xl it shrinks to icons by itself, so
 * nobody has to open or close it. Below lg the menu is a drawer. The server renders the wide one.
 */
const WIDE = '(min-width: 1280px)';
const subscribeWide = (listener: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};
const readWide = () => window.matchMedia(WIDE).matches;

/**
 * The person's own choice (collapse or expand the sidebar), kept in this browser. Nothing saved
 * means the screen decides, as above.
 */
const PANEL_KEY = 'vtp.sidebar';
const PANEL_EVENT = 'vtp:sidebar';
type PanelChoice = 'collapsed' | 'expanded' | null;
const subscribePanel = (listener: () => void) => {
  window.addEventListener(PANEL_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(PANEL_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
};
const readPanel = (): PanelChoice => {
  try {
    const value = window.localStorage.getItem(PANEL_KEY);
    return value === 'collapsed' || value === 'expanded' ? value : null;
  } catch {
    return null;
  }
};
const writePanel = (choice: 'collapsed' | 'expanded') => {
  try {
    window.localStorage.setItem(PANEL_KEY, choice);
  } catch {
    // Private mode: the choice lasts until the page is closed, which is fine.
  }
  window.dispatchEvent(new Event(PANEL_EVENT));
};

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
  sidebarUser,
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
  /** Who is signed in, at the foot of the wide sidebar (the drawer has `sidebarFooter`). */
  sidebarUser?: React.ReactNode;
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

  const wide = React.useSyncExternalStore(subscribeWide, readWide, () => true);
  const choice = React.useSyncExternalStore(subscribePanel, readPanel, () => null);
  const collapsed = choice ? choice === 'collapsed' : !wide;

  return (
    <div className="flex flex-1 bg-muted/30">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:shadow-lg focus:ring-2 focus:ring-ring"
      >
        Saltar al contenido
      </a>
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-background transition-[width] duration-200 lg:flex print:hidden',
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
        {sidebarUser ? (
          <div
            className={cn(
              'border-t p-3',
              collapsed && 'flex justify-center px-2 [&_[data-card-text]]:hidden',
            )}
          >
            {sidebarUser}
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => writePanel(collapsed ? 'expanded' : 'collapsed')}
          aria-label={collapsed ? 'Expandir el menú' : 'Contraer el menú'}
          title={collapsed ? 'Expandir el menú' : 'Contraer el menú'}
          className={cn(
            'flex items-center gap-3 border-t px-4 py-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
            ring,
            collapsed && 'justify-center px-0',
          )}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" aria-hidden />
          ) : (
            <>
              <PanelLeftClose className="h-4 w-4" aria-hidden />
              Contraer el menú
            </>
          )}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur lg:px-6 print:hidden">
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
            <CommandPalette groups={navGroups} />
            <NoticeBell />
            {topBar}
          </div>
        </header>
        <main
          id="contenido"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 outline-none lg:p-8"
        >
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
