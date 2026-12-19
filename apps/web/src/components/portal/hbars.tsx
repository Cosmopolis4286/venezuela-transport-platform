/** Horizontal bars, one per row (a route, a line): a name, a bar and its value. Plain CSS. */
export function HBars({
  rows,
  label,
  max,
}: {
  rows: { name: string; value: number; text: string }[];
  /** What the chart shows, for screen readers. */
  label: string;
  /** Value of a full bar; the largest row when omitted (use 100 for percentages). */
  max?: number;
}) {
  const full = max ?? Math.max(...rows.map((r) => r.value), 0);
  return (
    <ul className="flex flex-col gap-2" aria-label={label}>
      {rows.map((row) => (
        <li key={row.name} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3">
          <span className="truncate text-sm" title={row.name}>
            {row.name}
          </span>
          <div className="h-3 rounded-full bg-muted">
            <div
              className="h-3 rounded-full bg-primary/70"
              style={{
                width: `${full > 0 ? Math.min(100, Math.max((row.value / full) * 100, row.value > 0 ? 2 : 0)) : 0}%`,
              }}
            />
          </div>
          <span className="text-sm text-muted-foreground tabular-nums">{row.text}</span>
        </li>
      ))}
    </ul>
  );
}
