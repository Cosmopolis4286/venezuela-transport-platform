'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
 * Picks the portal's theme from a menu: light, dark, or the same as the device (ADR-345). The
 * choice is kept in this browser; a script in the page head applies it before the first paint.
 */
export function ThemeToggle() {
  // The server cannot see this browser's choice: it renders light and the client corrects it.
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'light' as Theme);
  const Icon = ICONS[theme];
  const choose = (value: string) => {
    const next = parseTheme(value);
    localStorage.setItem(THEME_STORAGE_KEY, next);
    apply(next);
    window.dispatchEvent(new Event(CHANGED));
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={`Tema: ${LABELS[theme].toLowerCase()}`}
          aria-label={`Tema: ${LABELS[theme].toLowerCase()}. Cambiar`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Icon className="h-4 w-4" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>Tema</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={choose}>
          {THEMES.map((value) => {
            const OptionIcon = ICONS[value];
            return (
              <DropdownMenuRadioItem key={value} value={value} className="gap-2">
                <OptionIcon className="h-4 w-4 text-muted-foreground" aria-hidden />
                <span className="flex flex-col">
                  <span>{LABELS[value]}</span>
                  <span className="text-xs text-muted-foreground">{HINTS[value]}</span>
                </span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
