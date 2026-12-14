import { File, Paths } from 'expo-file-system';
import { parseLastStretch, type LastStretch } from './last-stretch';

const file = () => new File(Paths.document, 'last-stretch.json');

export function readLastStretch(): LastStretch | null {
  try {
    const f = file();
    return parseLastStretch(f.exists ? f.textSync() : null);
  } catch {
    return null;
  }
}

export function saveLastStretch(value: LastStretch): void {
  try {
    const f = file();
    if (!f.exists) f.create();
    f.write(JSON.stringify(value));
  } catch {
    // Not remembered this time; the form still works.
  }
}

/** Sign-out: the next person on this phone must not see where the last one went. */
export function clearLastStretch(): void {
  try {
    const f = file();
    if (f.exists) f.delete();
  } catch {
    // Nothing to delete.
  }
}
