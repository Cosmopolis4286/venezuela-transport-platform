const TONES = {
  primary: 'bg-primary',
  teal: 'bg-teal dark:bg-teal-400',
  warning: 'bg-warning dark:bg-amber-500',
  destructive: 'bg-destructive',
  muted: 'bg-muted-foreground/40',
} as const;

export type SegmentTone = keyof typeof TONES;

/**
 * How one whole splits into a few parts (up to six): a thin segmented bar with a legend that
 * carries each part's name, figure and share, so colour is never the only way to tell them apart.
 * To rank or compare many parts use `HBars` instead.
 */
export function SegmentedBar({
  parts,
  label,
}: {
  parts: { name: string; value: number; text?: string; tone: SegmentTone }[];
  /** What the bar shows, for screen readers. */
  label: string;
}) {
  const shown = parts.filter((part) => part.value > 0);
  const total = shown.reduce((sum, part) => sum + part.value, 0);
  if (total <= 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={label}>
        {shown.map((part) => (
          <div
            key={part.name}
            className={`${TONES[part.tone]} min-w-1 first:rounded-l-full last:rounded-r-full`}
            style={{ width: `${(part.value / total) * 100}%` }}
            title={`${part.name}: ${part.text ?? part.value} (${Math.round((part.value / total) * 100)} %)`}
          />
        ))}
      </div>
      <ul className="flex flex-col gap-1 text-sm">
        {shown.map((part) => (
          <li key={part.name} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${TONES[part.tone]}`}
              />
              <span className="truncate">{part.name}</span>
            </span>
            <span className="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums">
              {part.text ?? part.value} · {Math.round((part.value / total) * 100)} %
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
