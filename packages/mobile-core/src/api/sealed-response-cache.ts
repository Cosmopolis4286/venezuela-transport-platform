import { AppState } from 'react-native';
import { openText, sealText } from '../storage/sealed-text';
import type { ResponseCache } from './response-cache';

/** Where an app keeps the cache's one file (each app adapts its own file API). */
export interface TextStorage {
  read(): string | null;
  write(text: string): void;
  remove(): void;
}

export interface SealedResponseCacheOptions {
  storage: TextStorage;
  /** Older answers are deleted: they can hold names and documents (ADR-049). */
  keepMs: number;
  /** The oldest answers go first beyond this many: the file is read and written whole. */
  maxEntries: number;
  /** The file is rewritten this long after the last change, not at every answer. */
  saveAfterMs?: number;
  seal?: (text: string) => string;
  open?: (text: string) => string | null;
  now?: () => number;
}

type Entries = Record<string, { value: unknown; savedAt: string }>;

/**
 * The last answer of each screen saved on the phone, sealed with the device key, so the app shows
 * them without signal (ADR-051). Deleted on signing out. Writing the whole file is synchronous on
 * the JS thread: a screen that refreshes every few seconds used to freeze the app each time, so
 * changes are gathered and written once, only when something changed, and when the app leaves the
 * front.
 */
export function createSealedResponseCache(options: SealedResponseCacheOptions): ResponseCache {
  const { storage, keepMs, maxEntries } = options;
  const saveAfterMs = options.saveAfterMs ?? 2_000;
  const seal = options.seal ?? sealText;
  const open = options.open ?? openText;
  const now = options.now ?? Date.now;

  let entries: Entries | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let watching = false;

  const trim = (all: Entries) => {
    for (const [key, entry] of Object.entries(all)) {
      if (now() - Date.parse(entry.savedAt) > keepMs) delete all[key];
    }
    const keys = Object.keys(all);
    if (keys.length > maxEntries) {
      keys
        .sort((a, b) => Date.parse(all[a]!.savedAt) - Date.parse(all[b]!.savedAt))
        .slice(0, keys.length - maxEntries)
        .forEach((key) => delete all[key]);
    }
  };

  const load = (): Entries => {
    if (entries) return entries;
    try {
      const text = storage.read();
      const opened = text ? open(text) : null;
      entries = opened ? (JSON.parse(opened) as Entries) : {};
    } catch {
      entries = {};
    }
    trim(entries);
    return entries;
  };

  const save = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    try {
      if (entries) trim(entries);
      storage.write(seal(JSON.stringify(entries ?? {})));
    } catch {
      // Kept in memory; written again with the next answer.
    }
  };

  const scheduleSave = () => {
    if (timer) return;
    timer = setTimeout(save, saveAfterMs);
    if (!watching) {
      watching = true;
      AppState.addEventListener('change', (state) => {
        if (state !== 'active' && timer) save();
      });
    }
  };

  return {
    read: <T>(key: string) => (load()[key] as { value: T; savedAt: string } | undefined) ?? null,
    write: (key, value) => {
      const all = load();
      const same = all[key] && JSON.stringify(all[key].value) === JSON.stringify(value);
      if (same) return;
      all[key] = { value, savedAt: new Date(now()).toISOString() };
      scheduleSave();
    },
    clear: () => {
      if (timer) clearTimeout(timer);
      timer = null;
      entries = {};
      try {
        storage.remove();
      } catch {
        // Nothing to delete.
      }
    },
  };
}
