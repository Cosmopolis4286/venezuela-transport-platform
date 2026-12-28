import type { OrganizationMembershipSummary } from '@vtp/shared-types';
import { hasWork, transportTabs } from './bar-tabs';

const member = (status: string) =>
  ({ organization: { status } }) as unknown as OrganizationMembershipSummary;

describe('hasWork', () => {
  it('needs a member of an active organization', () => {
    expect(hasWork(undefined)).toBe(false);
    expect(hasWork([])).toBe(false);
    expect(hasWork([member('pending_review'), member('suspended')])).toBe(false);
    expect(hasWork([member('pending_review'), member('active')])).toBe(true);
  });
});

const labels = { home: 'Inicio', work: 'Trabajo', notices: 'Avisos', more: 'Más' };

describe('transportTabs', () => {
  it('offers Trabajo only when there is work', () => {
    expect(transportTabs(true, 0, labels).map((tab) => tab.href)).toEqual([
      '/',
      '/work',
      '/notices',
      '/more',
    ]);
    expect(transportTabs(false, 0, labels).map((tab) => tab.href)).toEqual([
      '/',
      '/notices',
      '/more',
    ]);
  });

  it('carries the unread notices on the notices tab only', () => {
    const tabs = transportTabs(true, 4, labels);
    expect(tabs.filter((tab) => tab.badge).map((tab) => [tab.key, tab.badge])).toEqual([
      ['notices', 4],
    ]);
  });
});
