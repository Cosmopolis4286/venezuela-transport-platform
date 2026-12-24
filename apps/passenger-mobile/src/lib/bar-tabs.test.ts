import { LOCALES } from '@vtp/shared-types';
import { MESSAGES } from '../i18n/messages';
import { passengerTabs } from './bar-tabs';

const labels = MESSAGES.es.bar;

describe('passengerTabs', () => {
  it('gives someone signed in their trips, notices and account', () => {
    const tabs = passengerTabs(true, labels, 0);
    expect(tabs.map((tab) => tab.href)).toEqual(['/', '/bookings', '/notices', '/account']);
  });

  it('gives a visitor only what needs no account', () => {
    const tabs = passengerTabs(false, labels, 5);
    expect(tabs.map((tab) => tab.href)).toEqual(['/', '/lookup-booking', '/help', '/sign-in']);
    // Nothing of the signed-in tabs, and the unread count is not shown to someone not signed in.
    expect(tabs.some((tab) => tab.badge)).toBe(false);
  });

  it('carries the unread notices on the notices tab only', () => {
    const tabs = passengerTabs(true, labels, 3);
    expect(tabs.filter((tab) => tab.badge).map((tab) => [tab.key, tab.badge])).toEqual([
      ['notices', 3],
    ]);
  });

  it('belongs to the main screens only: not a booking, a payment or the sign-in', () => {
    // (How a path is matched to a tab is tested in @vtp/mobile-core.)
    const screens = (signedIn: boolean) =>
      passengerTabs(signedIn, labels, 0).flatMap((tab) => tab.paths);
    expect(screens(true)).toEqual(['/', '/bookings', '/notices', '/account']);
    expect(screens(false)).toEqual(['/', '/lookup-booking', '/help']);
    expect(screens(true)).not.toContain('/booking/[id]');
    expect(screens(false)).not.toContain('/sign-in');
  });

  it('has the same words in every language', () => {
    for (const locale of LOCALES) {
      for (const text of Object.values(MESSAGES[locale].bar)) expect(text).toBeTruthy();
    }
  });
});
