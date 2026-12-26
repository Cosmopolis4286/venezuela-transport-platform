/** One ratio against its limit (a wait against the time allowed): a thin track and its fill. */
export function Meter({
  value,
  max,
  over = 1,
  label,
}: {
  value: number;
  max: number;
  /** From this share of `max` the fill turns to warning (1: when it reaches the limit). */
  over?: number;
  /** For screen readers. */
  label: string;
}) {
  const share = max > 0 ? value / max : 0;
  return (
    <div
      className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(value, max)}
    >
      <div
        className={`h-full rounded-full ${share >= over ? 'bg-warning dark:bg-amber-500' : 'bg-primary/70'}`}
        style={{ width: `${Math.min(100, Math.max(share * 100, value > 0 ? 3 : 0))}%` }}
      />
    </div>
  );
}
