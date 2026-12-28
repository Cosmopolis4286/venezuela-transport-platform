import { describe, expect, it } from 'vitest';
import { isDark, nextTheme, parseTheme, THEME_SCRIPT } from './theme';

describe('theme', () => {
  it('defaults to light and keeps only known values', () => {
    expect(parseTheme(null)).toBe('light');
    expect(parseTheme('blue')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('system')).toBe('system');
  });

  it('cycles light, dark, system', () => {
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('system');
    expect(nextTheme('system')).toBe('light');
  });

  it('is dark when chosen, or when following a dark system', () => {
    expect(isDark('light', true)).toBe(false);
    expect(isDark('dark', false)).toBe(true);
    expect(isDark('system', true)).toBe(true);
    expect(isDark('system', false)).toBe(false);
  });

  it('has a head script that agrees with those rules', () => {
    const run = (stored: string | null, systemDark: boolean) => {
      const classes = new Set<string>();
      new Function('localStorage', 'matchMedia', 'document', THEME_SCRIPT)(
        { getItem: () => stored },
        () => ({ matches: systemDark }),
        { documentElement: { classList: { add: (c: string) => classes.add(c) } } },
      );
      return classes.has('dark');
    };
    for (const stored of [null, 'light', 'dark', 'system', 'junk']) {
      for (const systemDark of [false, true]) {
        expect(run(stored, systemDark)).toBe(isDark(parseTheme(stored), systemDark));
      }
    }
  });
});
