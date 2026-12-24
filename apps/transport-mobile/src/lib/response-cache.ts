import { openText, sealText, type ResponseCache } from '@vtp/mobile-core';
import { File, Paths } from 'expo-file-system';
import { AppState } from 'react-native';

/** Older answers are deleted: they can hold passengers' names (same as ADR-049). */
const KEEP_MS = 3 * 24 * 3600_000;

/** The file is rewritten this long after the last change, not at every answer. */
const SAVE_AFTER_MS = 2_000;
/** The oldest answers go first beyond this many: the file is read and written whole. */
const MAX_ENTRIES = 150;

type Entries = Record<string, { value: unknown; savedAt: string }>;

let entries: Entries | null = null;
const file = () => new File(Paths.document, 'saved-screens.json');

function load(): Entries {
  if (entries) return entries;
  try {
    const f = file();
    const text = f.exists ? openText(f.textSync()) : null;
    entries = text ? (JSON.parse(text) as Entries) : {};
  } catch {
    entries = {};
  }
  trim(entries);
  return entries;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;

/** Drops answers past their time and, beyond the cap, the oldest ones. */
function trim(all: Entries): void {
  const now = Date.now();
  for (const [key, entry] of Object.entries(all)) {
    if (now - Date.parse(entry.savedAt) > KEEP_MS) delete all[key];
  }
  const keys = Object.keys(all);
  if (keys.length > MAX_ENTRIES) {
    keys
      .sort((a, b) => Date.parse(all[a]!.savedAt) - Date.parse(all[b]!.savedAt))
      .slice(0, keys.length - MAX_ENTRIES)
      .forEach((key) => delete all[key]);
  }
}

/**
 * Writing the whole file (sealed) is synchronous on the JS thread: a screen that refreshes every
 * few seconds, or the cash-sale routes saved one after another, used to freeze the app each time.
 * Changes are gathered and written once, and also when the app leaves the front.
 */
function scheduleSave(): void {
  if (timer) return;
  timer = setTimeout(save, SAVE_AFTER_MS);
  if (!flushing) {
    flushing = true;
    AppState.addEventListener('change', (state) => {
      if (state !== 'active' && timer) save();
    });
  }
}

function save(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  try {
    if (entries) trim(entries);
    const f = file();
    if (!f.exists) f.create();
    f.write(sealText(JSON.stringify(entries ?? {})));
  } catch {
    // Kept in memory; written again with the next answer.
  }
}

/**
 * The last answer of each screen and the signed-in profile, saved on the phone so the app opens
 * and shows them without signal (ADR-051). Deleted on signing out.
 */
export const responseCache: ResponseCache = {
  read: <T>(key: string) => (load()[key] as { value: T; savedAt: string } | undefined) ?? null,
  write: (key, value) => {
    const all = load();
    const same = all[key] && JSON.stringify(all[key].value) === JSON.stringify(value);
    all[key] = { value, savedAt: new Date().toISOString() };
    // Screens that refresh often rarely change: the file is written only when something did.
    if (!same) scheduleSave();
  },
  clear: () => {
    if (timer) clearTimeout(timer);
    timer = null;
    entries = {};
    try {
      const f = file();
      if (f.exists) f.delete();
    } catch {
      // Nothing to delete.
    }
  },
};
