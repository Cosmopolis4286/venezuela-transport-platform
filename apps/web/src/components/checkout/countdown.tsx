'use client';

import { useEffect, useState } from 'react';
import { fill } from '@/lib/checkout';

/**
 * Time left to pay. The page computes `seconds` with the server's clock (a phone's clock may be
 * wrong) and refreshes it every few seconds; in between this counts down on its own.
 */
export function Countdown({
  seconds,
  label,
  over,
}: {
  seconds: number;
  label: string;
  over: string;
}) {
  const [end] = useState(() => Date.now() + seconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.round((end - now) / 1000));
  if (left === 0) return <span>{over}</span>;
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return <span aria-live="off">{fill(label, { time })}</span>;
}
