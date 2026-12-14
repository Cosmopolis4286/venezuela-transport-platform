import { cn } from '@/lib/utils';

/** A square tile with the big hour (or plate) of a list row, as in VenRuta's trip lists. */
export function RowTile({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'flex h-12 min-w-14 shrink-0 items-center justify-center rounded-lg bg-primary/10 px-2 text-base font-semibold text-primary tabular-nums',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Seats sold and held over capacity, as a thin bar with its legend. Plain CSS. */
export function OccupancyBar({
  sold,
  held,
  capacity,
}: {
  sold: number;
  held: number;
  capacity: number;
}) {
  const pct = (n: number) => (capacity > 0 ? Math.min((n / capacity) * 100, 100) : 0);
  return (
    <div className="flex flex-col gap-1" role="img" aria-label={`${sold} vendidos de ${capacity}`}>
      <div className="flex h-2 overflow-hidden rounded-full bg-muted">
        <div className="bg-primary" style={{ width: `${pct(sold)}%` }} />
        <div className="bg-primary/40" style={{ width: `${pct(held)}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">
        {sold} vendidos · {held} apartados · {Math.max(capacity - sold - held, 0)} libres de{' '}
        {capacity}
      </p>
    </div>
  );
}
