import type { BarTab } from '@vtp/mobile-core';
import type { OrganizationMembershipSummary } from '@vtp/shared-types';

/** Whether there is work to open: a member of at least one active organization. */
export function hasWork(
  memberships: readonly OrganizationMembershipSummary[] | undefined,
): boolean {
  return !!memberships?.some((m) => m.organization.status === 'active');
}

/**
 * The bottom bar of the drivers' and operators' app. «Trabajo» only appears once the person works
 * with an active organization (before that there is nothing to open), and the tools inside it
 * keep the permission each one had. «Más» holds the account, the money and the help.
 */
export function transportTabs(
  work: boolean,
  unreadNotices: number,
  labels: { home: string; work: string; notices: string; more: string },
): BarTab[] {
  return [
    {
      key: 'home',
      label: labels.home,
      icon: 'home-outline',
      activeIcon: 'home',
      href: '/',
      paths: ['/'],
    },
    ...(work
      ? [
          {
            key: 'work',
            label: labels.work,
            icon: 'briefcase-outline',
            activeIcon: 'briefcase',
            href: '/work',
            paths: ['/work'],
          } satisfies BarTab,
        ]
      : []),
    {
      key: 'notices',
      label: labels.notices,
      icon: 'notifications-outline',
      activeIcon: 'notifications',
      href: '/notices',
      paths: ['/notices'],
      badge: unreadNotices,
    },
    {
      key: 'more',
      label: labels.more,
      icon: 'menu-outline',
      activeIcon: 'menu',
      href: '/more',
      paths: ['/more'],
    },
  ];
}
