'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Keeps origin and destination apart in the search form: the stop chosen as origin is disabled in
 * the destination list (and the other way round), a destination that becomes equal to the origin
 * is cleared, and the browser blocks the submit with `message` if both are somehow the same.
 * Works on the DOM so the form stays a plain GET form that also works without JavaScript.
 */
export function StopPairGuard({
  message,
  fromName = 'from',
  toName = 'to',
}: {
  message: string;
  fromName?: string;
  toName?: string;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const [same, setSame] = useState(false);

  useEffect(() => {
    const form = marker.current?.closest('form');
    if (!form) return;
    const from = form.elements.namedItem(fromName) as HTMLSelectElement | null;
    const to = form.elements.namedItem(toName) as HTMLSelectElement | null;
    if (!from || !to) return;
    const sync = (event?: Event) => {
      // Changing the origin onto the chosen destination clears the destination.
      if (event?.target === from && from.value && from.value === to.value) to.value = '';
      for (const option of Array.from(to.options)) {
        option.disabled = option.value !== '' && option.value === from.value;
      }
      for (const option of Array.from(from.options)) {
        option.disabled = option.value !== '' && option.value === to.value;
      }
      const clash = from.value !== '' && from.value === to.value;
      to.setCustomValidity(clash ? message : '');
      setSame(clash);
    };
    sync();
    form.addEventListener('change', sync);
    return () => form.removeEventListener('change', sync);
  }, [message, fromName, toName]);

  return (
    <span ref={marker} className="contents">
      {same ? (
        <p role="alert" className="text-sm text-destructive sm:col-span-full">
          {message}
        </p>
      ) : null}
    </span>
  );
}
