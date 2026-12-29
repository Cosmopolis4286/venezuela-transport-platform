'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';
import { isDark, parseTheme, THEME_STORAGE_KEY, THEMES, type Theme } from '@/lib/theme';

const LABELS: Record<Theme, string> = { light: 'Claro', dark: 'Oscuro', system: 'Sistema' };
const HINTS: Record<Theme, string> = {
  light: 'Siempre claro',
  dark: 'Siempre oscuro',
  system: 'Igual que tu dispositivo',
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
 * The portal's theme as three buttons inside the account menu: light, dark, or the same as the
 * device (ADR-345, ADR-375). The choice is kept in this browser; a script in the page head applies
 * it before the first paint.
 */
export function ThemeChoice() {
  // The server cannot see this browser's choice: it renders light and the client corrects it.
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'light' as Theme);
  const choose = (next: Theme) => {
    localStorage.setItem(THEME_STORAGE_KEY, next);
    apply(next);
    window.dispatchEvent(new Event(CHANGED));
  };
  return (
    <div className="flex flex-col gap-1.5 px-3 py-2">
      <span className="text-xs font-medium text-muted-foreground">Tema</span>
      <div
        role="radiogroup"
        aria-label="Tema"
        className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
      >
        {THEMES.map((value) => {
          const Icon = ICONS[value];
          const selected = theme === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={selected}
              title={HINTS[value]}
              onClick={() => choose(value)}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none',
                selected
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden />
              {LABELS[value]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
