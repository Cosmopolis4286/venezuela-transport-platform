/** The portal's colour theme: a choice the person makes, kept in this browser (ADR-344). */
export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_STORAGE_KEY = 'vtp-theme';

/** No choice yet means light: the portal never turns dark on its own. */
export function parseTheme(value: string | null | undefined): Theme {
  return value === 'dark' || value === 'system' ? value : 'light';
}

/** The next one in the cycle light → dark → system. */
export function nextTheme(theme: Theme): Theme {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]!;
}

/** Whether the page should be dark for a choice and the system's preference. */
export function isDark(theme: Theme, systemPrefersDark: boolean): boolean {
  return theme === 'dark' || (theme === 'system' && systemPrefersDark);
}

/**
 * Runs in the `<head>` before the page paints, so a dark choice does not flash light. Keep it in
 * step with `parseTheme` and `isDark`.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;
