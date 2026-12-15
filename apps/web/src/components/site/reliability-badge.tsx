import { RELIABILITY_MIN_TRIPS, type Reliability } from '@vtp/shared-types';
import { Badge } from '@/components/ui/badge';
import type { Messages } from '@/i18n/messages';

const VARIANT = { high: 'success', medium: 'warning', low: 'destructive' } as const;

/** Public reliability of a company or route (ADR-128): level, rate and the numbers behind it. */
export function ReliabilityBadge({
  reliability,
  t,
  detailed = false,
}: {
  reliability: Reliability;
  t: Messages['catalog']['reliability'];
  detailed?: boolean;
}) {
  if (reliability.level === null || reliability.rate === null) {
    return detailed ? (
      <p className="text-xs text-muted-foreground">
        {t.noData} ({RELIABILITY_MIN_TRIPS}+)
      </p>
    ) : null;
  }
  return (
    <div className="flex flex-col gap-1">
      <Badge variant={VARIANT[reliability.level]} className="w-fit">
        {t[reliability.level]} · {reliability.rate}%
      </Badge>
      {detailed ? (
        <p className="text-xs text-muted-foreground">
          {t.summary
            .replace('{completed}', String(reliability.completed))
            .replace('{trips}', String(reliability.trips))
            .replace('{days}', String(reliability.windowDays))}
        </p>
      ) : null}
    </div>
  );
}
