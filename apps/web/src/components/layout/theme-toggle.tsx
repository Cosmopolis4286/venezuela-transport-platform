'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { isDark, nextTheme, parseTheme, THEME_STORAGE_KEY, type Theme } from '@/lib/theme';

const LABELS: Record<Theme, string> = {
  light: 'Tema claro',
  dark: 'Tema oscuro',
  system: 'Tema del sistema',
};
const ICONS = { light: Sun, dark: Moon, system: Monitor } as const;
const CHANGED = 'vtp-theme-changed';

function apply(theme: Theme) {
  const dark = isDark(theme, matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

const readTheme = (): Theme => parseTheme(localStorage.getItem(THEME_STORAGE_KEY));

/** The choice lives in this browser; also follows the system when it is the one chosen. */
function subscribe(onChange: () => void): () => void {
  const query = matchMedia('(prefers-color-scheme: dark)');
  const onSystem = () => {
    if (readTheme() === 'system') apply('system');
    onChange();
  };
  window.addEventListener(CHANGED, onChange);
  window.addEventListener('storage', onChange);
  query.addEventListener('change', onSystem);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener('storage', onChange);
    query.removeEventListener('change', onSystem);
  };
}

/**
 * Cycles the portal's theme: light, dark, or following the system (ADR-344). The choice is kept
 * in this browser; a script in the page head applies it before the first paint.
 */
export function ThemeToggle() {
  // The server cannot see this browser's choice: it renders light and the client corrects it.
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'light' as Theme);
  const Icon = ICONS[theme];
  const next = nextTheme(theme);
  return (
    <button
      type="button"
      onClick={() => {
        localStorage.setItem(THEME_STORAGE_KEY, next);
        apply(next);
        window.dispatchEvent(new Event(CHANGED));
      }}
      title={`${LABELS[theme]}. Toca para cambiar a: ${LABELS[next].toLowerCase()}.`}
      aria-label={`${LABELS[theme]}. Cambiar a: ${LABELS[next].toLowerCase()}`}
      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}
