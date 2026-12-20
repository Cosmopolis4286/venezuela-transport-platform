import { describe, expect, it } from 'vitest';
import { HELP_FAQ, HELP_GUIDES, HELP_NEWS, forHelpAudience } from './help.js';

describe('help center', () => {
  it('has unique ids and complete entries', () => {
    for (const list of [HELP_FAQ, HELP_GUIDES]) {
      const ids = list.map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    for (const guide of HELP_GUIDES) expect(guide.steps.length).toBeGreaterThan(0);
    for (const news of HELP_NEWS) expect(news.date).toMatch(/^\d{4}-\d{2}(-\d{2})?$/);
  });

  it('filters by audience and keeps the entries for everyone', () => {
    const drivers = forHelpAudience(HELP_FAQ, 'driver');
    expect(drivers.some((f) => f.audience === 'organization')).toBe(false);
    expect(drivers.some((f) => !f.audience)).toBe(true);
    expect(forHelpAudience(HELP_FAQ, 'organization').some((f) => f.audience === 'driver')).toBe(
      false,
    );
  });
});
