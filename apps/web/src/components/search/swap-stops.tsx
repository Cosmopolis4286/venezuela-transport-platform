'use client';

import { ArrowLeftRight } from 'lucide-react';
import { useRef } from 'react';

/**
 * Swaps the origin and the destination of the search form. It acts on the DOM (like the stop-pair
 * guard) so the form stays a plain GET form; without JavaScript the button does nothing and the
 * two lists still work.
 */
export function SwapStops({ label }: { label: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const swap = () => {
    const form = ref.current?.closest('form');
    const from = form?.elements.namedItem('from') as HTMLSelectElement | null;
    const to = form?.elements.namedItem('to') as HTMLSelectElement | null;
    if (!from || !to) return;
    const [a, b] = [from.value, to.value];
    // The guard disables the stop chosen on the other side, so free both before swapping.
    for (const option of [...Array.from(from.options), ...Array.from(to.options)]) {
      option.disabled = false;
    }
    from.value = b;
    to.value = a;
    from.dispatchEvent(new Event('change', { bubbles: true }));
    to.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return (
    <button
      ref={ref}
      type="button"
      onClick={swap}
      aria-label={label}
      title={label}
      className="mx-auto hidden h-10 w-10 items-center justify-center rounded-full border bg-card text-navy shadow-sm transition-colors hover:bg-muted sm:flex dark:text-foreground"
    >
      <ArrowLeftRight className="h-4 w-4" />
    </button>
  );
}
