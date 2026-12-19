/**
 * One bar per day, week or month, as VenRuta's "Ventas de la semana". Plain CSS: nothing to
 * hydrate. With many bars the values and most labels are left out so it stays readable.
 */
export function WeekBars({
  days,
  format,
  label = 'Ventas por día',
}: {
  days: { label: string; value: number }[];
  format: (value: number) => string;
  /** What the chart shows, for screen readers. */
  label?: string;
}) {
  const max = Math.max(...days.map((d) => d.value), 0);
  const showValues = days.length <= 14;
  const labelEvery = Math.max(1, Math.ceil(days.length / 14));
  return (
    <div className="flex h-44 items-end gap-1 sm:gap-2" role="list" aria-label={label}>
      {days.map((day, index) => (
        <div
          key={`${day.label}-${index}`}
          role="listitem"
          className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
          title={`${day.label}: ${format(day.value)}`}
        >
          <span className="hidden text-xs text-muted-foreground tabular-nums sm:block">
            {showValues && day.value > 0 ? format(day.value) : ''}
          </span>
          <div
            className="w-full max-w-10 rounded-t-md bg-primary/70"
            style={{
              height: `${max > 0 ? Math.max((day.value / max) * 100, day.value > 0 ? 4 : 0) : 0}%`,
            }}
          />
          <span className="h-4 text-xs whitespace-nowrap text-muted-foreground">
            {index % labelEvery === 0 ? day.label : ''}
          </span>
        </div>
      ))}
    </div>
  );
}
