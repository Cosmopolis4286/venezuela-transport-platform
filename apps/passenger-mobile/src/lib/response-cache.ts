import { createSealedResponseCache, type ResponseCache } from '@vtp/mobile-core';
import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'saved-screens.json');

/**
 * The last answer of each screen and the signed-in profile, saved on the phone so the app opens
 * and shows them without signal (ADR-051). Older answers go after 3 days (they can hold
 * bookings and names, same as ADR-049); deleted on signing out.
 */
export const responseCache: ResponseCache = createSealedResponseCache({
  keepMs: 3 * 24 * 3600_000,
  maxEntries: 120,
  storage: {
    read: () => {
      const f = file();
      return f.exists ? f.textSync() : null;
    },
    write: (text) => {
      const f = file();
      if (!f.exists) f.create();
      f.write(text);
    },
    remove: () => {
      const f = file();
      if (f.exists) f.delete();
    },
  },
});
