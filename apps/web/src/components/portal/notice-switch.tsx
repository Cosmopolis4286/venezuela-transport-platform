'use client';

import type { NotificationCategory } from '@vtp/shared-types';
import { useState, useTransition } from 'react';
import { toast } from '@/components/ui/use-toast';
import { setNoticePreference } from '@/app/(site)/portal/(general)/account/actions';
import { cn } from '@/lib/utils';

/** A switch for one group of notices on one channel; saves on click and undoes if it fails. */
export function NoticeSwitch({
  category,
  channel,
  initial,
  label,
}: {
  category: NotificationCategory;
  channel: 'push' | 'email';
  initial: boolean;
  label: string;
}) {
  const [on, setOn] = useState(initial);
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={pending}
      onClick={() => {
        const next = !on;
        setOn(next);
        startTransition(async () => {
          const result = await setNoticePreference(category, channel, next);
          if (!result.ok) {
            setOn(!next);
            toast({ variant: 'destructive', description: 'No pudimos guardar el cambio.' });
          }
        });
      }}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60',
        on ? 'bg-teal' : 'bg-muted-foreground/30',
      )}
    >
      <span
        className={cn(
          'inline-block h-5 w-5 rounded-full bg-white shadow transition-transform',
          on ? 'translate-x-5' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}
