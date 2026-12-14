import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

/** Coming back to a screen within this time does not download it again (data and signal cost). */
export const REFRESH_MIN_GAP_MS = 30_000;

/** True when the data is old enough to download again. */
export function shouldReload(loadedAt: number, now: number, minGapMs: number): boolean {
  return now - loadedAt >= minGapMs;
}

/**
 * Reloads data when the user comes back to a screen (not on the first focus, which already loads),
 * unless it was loaded less than `minGapMs` ago. Screens where seconds matter (taxi requests, a
 * trip underway) pass 0.
 */
export function useRefreshOnFocus(
  reload: () => Promise<void>,
  minGapMs: number = REFRESH_MIN_GAP_MS,
) {
  const firstFocus = useRef(true);
  const loadedAt = useRef(0);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        loadedAt.current = Date.now();
        return;
      }
      if (!shouldReload(loadedAt.current, Date.now(), minGapMs)) return;
      loadedAt.current = Date.now();
      void reload();
    }, [reload, minGapMs]),
  );
}
