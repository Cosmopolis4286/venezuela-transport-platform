import { describe, expect, it } from 'vitest';
import { ROAD_REPORT_CATEGORIES } from '../api/road-reports.js';
import { LOCALES } from './locales.js';
import { notificationMessages } from './notification-messages.js';

describe('road report notice (ADR-130)', () => {
  it('names the problem, the place and the route in every language, for every category', () => {
    for (const locale of LOCALES) {
      const messages = notificationMessages(locale);
      const seen = new Set<string>();
      for (const category of ROAD_REPORT_CATEGORIES) {
        const text = messages.roadReportVerified(category, 'Puente Caroní', 'Casacoima – Tucupita');
        expect(text.title).not.toBe('');
        expect(text.body).toContain('Puente Caroní');
        expect(text.body).toContain('Casacoima – Tucupita');
        expect(text.body).not.toContain('undefined');
        seen.add(text.body);
      }
      // Each category reads differently.
      expect(seen.size).toBe(ROAD_REPORT_CATEGORIES.length);
    }
  });
});
