'use client';

import { Clock } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { countdown } from '@/lib/trip-share';

const subscribe = (onChange: () => void) => {
  const timer = setInterval(onChange, 30_000);
  return () => clearInterval(timer);
};
/** The minute, so a re-render happens at most every 30 s. */
const snapshot = () => Math.floor(Date.now() / 60_000);

/** «Sale en 3 h 20 min», updating on its own; nothing on the server (it depends on the clock). */
export function TripCountdown({ departsAt }: { departsAt: string }) {
  const minute = useSyncExternalStore(subscribe, snapshot, () => null);
  if (minute === null) return null;
  const text = countdown(Math.round((Date.parse(departsAt) - minute * 60_000) / 60_000));
  if (!text) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
      <Clock className="h-3.5 w-3.5" aria-hidden />
      {text}
    </span>
  );
}
