import { GUEST_BURST_THRESHOLD, type GuestBurst } from '@vtp/shared-types';

export interface GuestCreation {
  ip: string;
  userId: string;
  at: Date;
}

const SHOWN_IDS = 5;

/** IPs that created `threshold` guests or more, the busiest first. Pure: the service reads the log. */
export function guestBursts(
  creations: GuestCreation[],
  threshold = GUEST_BURST_THRESHOLD,
): GuestBurst[] {
  const byIp = new Map<string, GuestCreation[]>();
  for (const c of creations) byIp.set(c.ip, [...(byIp.get(c.ip) ?? []), c]);
  return [...byIp.entries()]
    .filter(([, list]) => list.length >= threshold)
    .map(([ip, list]) => {
      const sorted = [...list].sort((a, b) => b.at.getTime() - a.at.getTime());
      return {
        ip,
        guests: list.length,
        firstAt: sorted[sorted.length - 1]!.at.toISOString(),
        lastAt: sorted[0]!.at.toISOString(),
        recentGuestIds: sorted.slice(0, SHOWN_IDS).map((c) => c.userId),
      };
    })
    .sort((a, b) => b.guests - a.guests);
}
