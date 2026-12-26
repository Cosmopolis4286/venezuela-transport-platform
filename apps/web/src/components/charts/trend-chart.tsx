/**
 * A single series over time as a line with a soft area under it (a trend reads better as a line
 * than as bars). Plain SVG + CSS, no script: the line stretches to the width, the dots and the
 * hover areas are HTML so they stay round. Hover (or long-press) a point to read its value; the
 * last value is always written next to its dot.
 */
export function TrendChart({
  points,
  format,
  label,
  max,
  height = 176,
}: {
  points: { label: string; value: number }[];
  format: (value: number) => string;
  /** What the chart shows, for screen readers. */
  label: string;
  /** Value of the top of the chart; the highest point when omitted (100 for percentages). */
  max?: number;
  height?: number;
}) {
  const n = points.length;
  if (n === 0) return null;
  const top = Math.max(max ?? Math.max(...points.map((p) => p.value), 0), 0) || 1;
  const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const y = (value: number) => 100 - Math.min(100, Math.max(0, (value / top) * 100));
  const line = points.map(
    (p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(2)},${y(p.value).toFixed(2)}`,
  );
  const area = `${line.join(' ')} L${x(n - 1).toFixed(2)},100 L${x(0).toFixed(2)},100 Z`;
  const labelEvery = Math.max(1, Math.ceil(n / 8));
  const last = points[n - 1]!;
  const peakAt = points.reduce((best, p, i) => (p.value > points[best]!.value ? i : best), 0);
  const peak = points[peakAt]!;
  const summary = `${label}: de ${format(points[0]!.value)} a ${format(last.value)}, el más alto ${format(Math.max(...points.map((p) => p.value)))}`;
  return (
    <figure className="flex flex-col gap-1" aria-label={summary}>
      <div className="grid grid-cols-[auto_1fr] gap-x-2" style={{ height }}>
        <div className="flex flex-col justify-between text-xs text-muted-foreground tabular-nums">
          <span>{format(top)}</span>
          <span>{format(0)}</span>
        </div>
        <div className="relative">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
            aria-hidden
          >
            {[0, 50, 100].map((line) => (
              <line
                key={line}
                x1="0"
                x2="100"
                y1={line}
                y2={line}
                className="stroke-border"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={area} className="fill-primary/10" />
            <path
              d={line.join(' ')}
              className="fill-none stroke-primary"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {points.map((point, i) => (
            <span
              key={`${point.label}-${i}`}
              title={`${point.label}: ${format(point.value)}`}
              className="group absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ left: `${x(i)}%`, top: `${y(point.value)}%` }}
            >
              <span
                className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary ${i === n - 1 ? 'h-3 w-3' : 'h-0 w-0 group-hover:h-3 group-hover:w-3'}`}
              />
            </span>
          ))}
          {peak.value > 0 ? (
            <span
              className={`pointer-events-none absolute -translate-y-full pb-2 text-xs font-medium whitespace-nowrap tabular-nums ${x(peakAt) > 80 ? '-translate-x-full' : x(peakAt) < 20 ? '' : '-translate-x-1/2'}`}
              style={{ left: `${x(peakAt)}%`, top: `${y(peak.value)}%` }}
            >
              {format(peak.value)}
            </span>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-[auto_1fr] gap-x-2 text-xs text-muted-foreground">
        <span aria-hidden className="invisible">
          {format(top)}
        </span>
        <div className="relative h-4">
          {points.map((point, i) =>
            i % labelEvery === 0 && (i === 0 || n - 1 - i >= labelEvery / 2) ? (
              <span
                key={`${point.label}-${i}`}
                className={`absolute whitespace-nowrap ${i === 0 ? '' : '-translate-x-1/2'}`}
                style={{ left: `${x(i)}%` }}
              >
                {point.label}
              </span>
            ) : null,
          )}
          {n > 1 ? <span className="absolute right-0 whitespace-nowrap">{last.label}</span> : null}
        </div>
      </div>
    </figure>
  );
}
