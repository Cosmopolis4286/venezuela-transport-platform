import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Where the person is in the purchase: seats → passengers → payment → ticket. */
export function CheckoutSteps({
  current,
  labels,
  ariaLabel,
}: {
  /** 0-based index into `labels`. */
  current: number;
  labels: string[];
  ariaLabel: string;
}) {
  return (
    <ol aria-label={ariaLabel} className="flex items-center gap-2 text-xs sm:text-sm">
      {labels.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={label}
            aria-current={active ? 'step' : undefined}
            className="flex min-w-0 flex-1 items-center gap-2"
          >
            <span
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                done && 'border-emerald-600 bg-emerald-600 text-white',
                active && 'border-primary bg-primary text-primary-foreground',
                !done && !active && 'text-muted-foreground',
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : index + 1}
            </span>
            <span
              className={cn(
                'truncate',
                active ? 'font-semibold' : 'text-muted-foreground',
                !active && 'hidden sm:inline',
              )}
            >
              {label}
            </span>
            {index < labels.length - 1 ? (
              <span className="h-px flex-1 bg-border" aria-hidden />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
