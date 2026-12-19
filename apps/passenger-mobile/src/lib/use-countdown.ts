import { useAuth } from '@vtp/mobile-core';
import { useEffect, useState } from 'react';

/**
 * Whole seconds left until `iso` (0 once reached), ticking every second. Counts with the server's
 * clock (learned from the API's responses): a phone whose clock is wrong would otherwise show a
 * payment timer that is minutes off.
 */
export function useSecondsLeft(iso: string | null): number {
  const { api } = useAuth();
  const [now, setNow] = useState(() => api.serverNow());
  useEffect(() => {
    if (!iso) return;
    const timer = setInterval(() => setNow(api.serverNow()), 1000);
    return () => clearInterval(timer);
  }, [iso, api]);
  return iso ? Math.max(0, Math.floor((Date.parse(iso) - now) / 1000)) : 0;
}

export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
