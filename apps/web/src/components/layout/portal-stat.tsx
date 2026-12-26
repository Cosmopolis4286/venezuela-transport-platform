import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { Meter } from '@/components/charts/meter';
import { Sparkline } from '@/components/charts/sparkline';
import { cn } from '@/lib/utils';

const TINTS = {
  blue: 'bg-primary/10 text-primary',
  teal: 'bg-teal/10 text-teal',
  green: 'bg-success/10 text-success',
  amber: 'bg-warning/15 text-warning',
} as const;

/**
 * VenRuta's stat tile: a small label, a big figure and an optional note. With an `icon` it
 * becomes the panel tile (icon square on the left). Server-safe.
 */
export function PortalStat({
  label,
  value,
  note,
  tone = 'default',
  icon: Icon,
  tint = 'blue',
  href,
  trend,
  meter,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  tone?: 'default' | 'warning';
  icon?: LucideIcon;
  tint?: keyof typeof TINTS;
  /** Makes the whole tile a link. */
  href?: string;
  /** The last days of this figure, drawn as a tiny line under it. */
  trend?: number[];
  /** A ratio against a limit (a wait against the time allowed), drawn as a thin meter. */
  meter?: { value: number; max: number; label: string };
}) {
  const classes = cn(
    'flex rounded-xl border bg-card p-4',
    href &&
      'transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
    Icon ? 'items-center gap-4' : 'flex-col gap-1',
    tone === 'warning' && 'border-warning/50',
  );
  const content = (
    <>
      {Icon ? (
        <span
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg',
            TINTS[tint],
          )}
        >
          <Icon className="h-5 w-5" />
        </span>
      ) : null}
      <div className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cn(
            'text-muted-foreground',
            Icon ? 'text-xs' : 'text-xs font-medium tracking-wide uppercase',
          )}
        >
          {label}
        </span>
        <span className="truncate text-2xl font-semibold tabular-nums">{value}</span>
        {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
        {trend ? <Sparkline values={trend} label={`Últimos días: ${label}`} /> : null}
        {meter ? <Meter value={meter.value} max={meter.max} label={meter.label} /> : null}
      </div>
    </>
  );
  return href ? (
    <Link href={href} className={classes}>
      {content}
    </Link>
  ) : (
    <div className={classes}>{content}</div>
  );
}

export function PortalStats({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>;
}
