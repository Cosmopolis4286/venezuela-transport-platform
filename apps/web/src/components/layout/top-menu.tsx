'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * A small panel that opens under a button of the top bar (user menu, alerts). The server renders
 * the content (links, forms) and passes it as children, so no function crosses to the client.
 * Closes with Escape (the focus goes back to its button), a click outside, or choosing a link
 * inside. Keyboard: opening moves the focus to the first link or button; the arrows, Home and End
 * move between them; Tab out of the panel closes it.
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
  const button = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const focusable = () =>
    Array.from(
      panel.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [],
    );
  const id = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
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

  // Opened with the keyboard (or a click): the first item is ready for the arrows.
  React.useEffect(() => {
    if (open) focusable()[0]?.focus();
  }, [open]);

  const onPanelKey = (event: React.KeyboardEvent) => {
    const items = focusable();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      event.preventDefault();
      items[(to + items.length) % items.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(items.length - 1);
    else if (event.key === 'Tab') setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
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
          ref={panel}
          onKeyDown={onPanelKey}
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
