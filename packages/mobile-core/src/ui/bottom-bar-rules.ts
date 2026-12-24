import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** One button of the bottom bar. */
export interface BarTab {
  key: string;
  label: string;
  icon: IconName;
  /** The icon while this tab is the current one (the filled version, usually). */
  activeIcon?: IconName;
  href: string;
  /** Screens that belong to this tab: the bar shows on them and marks this tab. */
  paths: string[];
  /** How many things wait here (unread notices): a small count on the icon. */
  badge?: number;
}

/** `/bookings/` and `/bookings` are the same screen; the empty path is the root. */
export function normalizePath(pathname: string): string {
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return trimmed === '' ? '/' : trimmed;
}

/**
 * The tab the current screen belongs to, or null: the bar only shows on the main screens of each
 * tab, never inside a trip, a payment or a form, where it would only be in the way.
 */
export function currentTab(pathname: string, tabs: readonly BarTab[]): BarTab | null {
  const path = normalizePath(pathname);
  return (
    tabs.find((tab) => tab.paths.some((candidate) => normalizePath(candidate) === path)) ?? null
  );
}

/**
 * How to move to a tab so the stack stays short. Home is the root: going back to it closes what is
 * open above it. From home a tab opens on top of it; from another tab it replaces the current one,
 * so pressing four tabs in a row never builds a stack of four screens.
 */
export function tabMove(from: string, to: BarTab): 'home' | 'push' | 'replace' {
  if (normalizePath(to.href) === '/') return 'home';
  return normalizePath(from) === '/' ? 'push' : 'replace';
}
