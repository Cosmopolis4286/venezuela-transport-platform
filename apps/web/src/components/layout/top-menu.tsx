'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * A small panel that opens under a button of the top bar (user menu, alerts). The server renders
 * the content (links, forms) and passes it as children, so no function crosses to the client.
 * Closes with Escape, a click outside, or choosing a link inside.
 */
export function TopMenu({
  trigger,
  label,
  children,
  align = 'right',
  className,
  triggerClassName,
}: {
  trigger: React.ReactNode;
  /** Accessible name of the button. */
  label: string;
  children: React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const id = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={cn(
          'flex items-center gap-2 rounded-lg p-1.5 text-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none',
          triggerClassName,
        )}
      >
        {trigger}
      </button>
      {open ? (
        <div
          id={id}
          onClick={(event) => {
            // Choosing a link closes the panel; buttons and fields inside keep it open.
            if ((event.target as HTMLElement).closest('a')) setOpen(false);
          }}
          className={cn(
            'absolute top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border bg-background p-2 shadow-lg',
            align === 'right' ? 'right-0' : 'left-0',
            className,
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
