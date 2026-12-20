import { describe, expect, it } from 'vitest';
import { HELP_AUDIENCES, HELP_DEFAULTS, helpSteps, pickHelpText } from './help.js';

describe('help center', () => {
  it('has Spanish text and at least one audience in every default', () => {
    for (const entry of HELP_DEFAULTS) {
      expect(entry.content.es?.title).toBeTruthy();
      expect(entry.content.es?.body).toBeTruthy();
      expect(entry.audiences.length).toBeGreaterThan(0);
      if (entry.kind === 'news') expect(entry.date).toMatch(/^\d{4}-\d{2}(-\d{2})?$/);
    }
  });

  it('covers every audience and translates the passenger entries', () => {
    for (const audience of HELP_AUDIENCES) {
      expect(HELP_DEFAULTS.some((e) => e.audiences.includes(audience))).toBe(true);
    }
    for (const entry of HELP_DEFAULTS.filter((e) => e.audiences.includes('passenger'))) {
      expect(entry.content.en?.title).toBeTruthy();
      expect(entry.content['pt-BR']?.title).toBeTruthy();
    }
  });

  it('falls back to Spanish and splits guide steps', () => {
    expect(pickHelpText({ es: { title: 'a', body: 'b' } }, 'en')?.title).toBe('a');
    expect(pickHelpText({ en: { title: 'x', body: 'y' } }, 'pt-BR')?.title).toBe('x');
    expect(pickHelpText({}, 'es')).toBeNull();
    expect(helpSteps('uno\n\n dos \n')).toEqual(['uno', 'dos']);
  });
});
