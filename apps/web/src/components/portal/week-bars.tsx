/** One bar per day, as VenRuta's "Ventas de la semana". Plain CSS: nothing to hydrate. */
export function WeekBars({
  days,
  format,
}: {
  days: { label: string; value: number }[];
  format: (value: number) => string;
}) {
  const max = Math.max(...days.map((d) => d.value), 0);
  return (
    <div className="flex h-44 items-end gap-2" role="list" aria-label="Ventas por día">
      {days.map((day) => (
        <div
          key={day.label}
          role="listitem"
          className="flex h-full flex-1 flex-col items-center justify-end gap-1"
          title={`${day.label}: ${format(day.value)}`}
        >
          <span className="hidden text-xs text-muted-foreground tabular-nums sm:block">
            {day.value > 0 ? format(day.value) : ''}
          </span>
          <div
            className="w-full max-w-10 rounded-t-md bg-primary/70"
            style={{
              height: `${max > 0 ? Math.max((day.value / max) * 100, day.value > 0 ? 4 : 0) : 0}%`,
            }}
          />
          <span className="text-xs text-muted-foreground">{day.label}</span>
        </div>
      ))}
    </div>
  );
}
