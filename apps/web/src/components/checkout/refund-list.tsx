import type { RefundTier } from '@vtp/shared-types';
import { fill } from '@/lib/checkout';
import { hoursText } from '@/lib/ticket';
import type { Messages } from '@/i18n/messages';

/**
 * What cancelling returns: one line per tier (the more notice, the more is returned), then «after
 * that, nothing». Used before booking (`BookTrip`) and on the booking page (`TicketInfo`).
 */
export function RefundList({
  tiers,
  withFee,
  t,
}: {
  tiers: readonly RefundTier[];
  /** The booking pays a service fee, which is returned in the same proportion. */
  withFee: boolean;
  t: Messages['checkout'];
}) {
  const sorted = [...tiers].sort((a, b) => b.hoursBefore - a.hoursBefore);
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {sorted.map((tier) => (
        <li key={tier.hoursBefore}>
          {fill(t.refundTier, { time: hoursText(tier.hoursBefore), percent: tier.percent })}
        </li>
      ))}
      <li>{t.refundNone}</li>
      {withFee ? <li>{t.refundFee}</li> : null}
    </ul>
  );
}
