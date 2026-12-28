'use client';

import { WifiOff } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { connectionText, segmentOf } from '@/i18n/connection';

function subscribe(notify: () => void) {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
}

/** True while the browser reports no network. The server always renders "online". */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * A strip at the top while the device has no network. Weak signal is not "offline" to the browser,
 * so this only covers the clear case; screens still handle slow or failed requests themselves.
 */
export function ConnectionBanner() {
  const online = useOnline();
  const text = connectionText(segmentOf(usePathname()));
  if (online) return null;
  return (
    <div
      role="status"
      className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-amber-100 dark:bg-amber-500/15 px-4 py-2 text-center text-sm text-amber-950 dark:text-amber-300 print:hidden"
    >
      <WifiOff aria-hidden className="size-4 shrink-0" />
      <span>{text.offline}</span>
    </div>
  );
}
