import type { BarTab } from '@vtp/mobile-core';

/** The words of the bar, in the language in use (the passenger app's `bar` texts). */
export interface BarLabels {
  home: string;
  trips: string;
  notices: string;
  account: string;
  lookup: string;
  help: string;
  signIn: string;
}

/**
 * The bottom bar of the passenger app. Someone signed in (a guest too: its trips are saved) has
 * their trips, notices and account one tap away; a visitor, who has no account yet, can look up a
 * booking, read the help or sign in. The screens that need an account stay behind the same guard
 * as before: the bar only offers what the person can open.
 */
export function passengerTabs(
  signedIn: boolean,
  labels: BarLabels,
  unreadNotices: number,
): BarTab[] {
  const home: BarTab = {
    key: 'home',
    label: labels.home,
    icon: 'home-outline',
    activeIcon: 'home',
    href: '/',
    paths: ['/'],
  };
  if (signedIn) {
    return [
      home,
      {
        key: 'trips',
        label: labels.trips,
        icon: 'ticket-outline',
        activeIcon: 'ticket',
        href: '/bookings',
        paths: ['/bookings'],
      },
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
        key: 'account',
        label: labels.account,
        icon: 'person-outline',
        activeIcon: 'person',
        href: '/account',
        paths: ['/account'],
      },
    ];
  }
  return [
    home,
    {
      key: 'lookup',
      label: labels.lookup,
      icon: 'search-outline',
      activeIcon: 'search',
      href: '/lookup-booking',
      paths: ['/lookup-booking'],
    },
    {
      key: 'help',
      label: labels.help,
      icon: 'help-circle-outline',
      activeIcon: 'help-circle',
      href: '/help',
      paths: ['/help'],
    },
    // The sign-in screen is full screen: the tab opens it but the bar does not show there.
    { key: 'signIn', label: labels.signIn, icon: 'log-in-outline', href: '/sign-in', paths: [] },
  ];
}
