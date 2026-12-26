/** A tiny trend line for a stat tile: the shape of the last days, no axes. Plain SVG. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 0) || 1;
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const path = values
    .map((value, i) => {
      const x = (i / (values.length - 1)) * 100;
      const y = 92 - ((value - min) / span) * 84;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="mt-1 h-7 w-full overflow-visible"
      role="img"
      aria-label={label}
    >
      <path
        d={path}
        className="fill-none stroke-primary/70"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
