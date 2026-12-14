'use client';

import { useEffect, useRef } from 'react';

const DAY_MS = 86_400_000;

/**
 * Keeps a pair of date fields in order inside the form that contains it: the end can't be before
 * the start (the native picker greys those days out and the submit is blocked with `message`),
 * and a period longer than `maxDays` (both ends included) is refused with `maxMessage`. Works on
 * the DOM so GET forms stay plain forms. Renders nothing.
 */
export function DateRangeGuard({
  fromName,
  toName,
  message,
  maxDays,
  maxMessage,
}: {
  fromName: string;
  toName: string;
  message: string;
  maxDays?: number;
  maxMessage?: string;
}) {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const form = marker.current?.closest('form');
    if (!form) return;
    const from = form.elements.namedItem(fromName) as HTMLInputElement | null;
    const to = form.elements.namedItem(toName) as HTMLInputElement | null;
    if (!from || !to) return;
    const toMin = to.min;
    const fromMax = from.max;
    const sync = () => {
      to.min = from.value && from.value > toMin ? from.value : toMin;
      from.max = to.value && (!fromMax || to.value < fromMax) ? to.value : fromMax;
      let problem = '';
      if (from.value && to.value) {
        if (to.value < from.value) problem = message;
        else if (maxDays) {
          const days = (Date.parse(to.value) - Date.parse(from.value)) / DAY_MS + 1;
          if (days > maxDays) problem = maxMessage ?? message;
        }
      }
      to.setCustomValidity(problem);
    };
    sync();
    form.addEventListener('change', sync);
    form.addEventListener('input', sync);
    return () => {
      form.removeEventListener('change', sync);
      form.removeEventListener('input', sync);
    };
  }, [fromName, toName, message, maxDays, maxMessage]);

  return <span ref={marker} hidden />;
}
