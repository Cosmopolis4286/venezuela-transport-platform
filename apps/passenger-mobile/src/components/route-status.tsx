import { Banner, Body, useApi, usePolling } from '@vtp/mobile-core';
import { localTime, type RouteDayStatus } from '@vtp/shared-types';
import { useT } from '@/i18n/use-t';

const POLL_MS = 60_000;

/**
 * Is this route running today? (ADR-309) One line built from the line's notice, closed dates,
 * cancelled and late departures, and the cars on the way. Public: no account needed.
 */
export function RouteStatus({ routeId }: { routeId: string }) {
  const { t } = useT();
  const status = useApi<RouteDayStatus>(`/catalog/routes/${encodeURIComponent(routeId)}/status`, {
    auth: false,
    cache: false,
  });
  const { reload } = status;
  usePolling(reload, POLL_MS);
  const data = status.data;
  if (!data) return null;
  const s = t.routeStatus;
  if (data.state === 'no_service' && data.notice) {
    return <Banner tone="warning">{s.noService(data.notice.reason)}</Banner>;
  }
  const lines: string[] = [];
  if (data.state === 'running') lines.push(s.running(data.carsOnTheWay));
  if (data.nextDepartureAt) {
    const time = localTime(data.nextDepartureAt);
    lines.push(data.delayMinutes > 0 ? s.upcomingLate(time, data.delayMinutes) : s.upcoming(time));
  }
  if (data.state === 'finished') lines.push(s.finished);
  if (data.state === 'closed') lines.push(s.closed);
  if (data.state === 'not_today') lines.push(s.notToday);
  if (data.cancelledToday > 0) lines.push(s.cancelled(data.cancelledToday));
  if (lines.length === 0) return null;
  const warn = data.delayMinutes > 0 || data.cancelledToday > 0 || data.state === 'closed';
  return warn ? (
    <Banner tone="warning">{lines.join(' ')}</Banner>
  ) : (
    <Body muted>{lines.join(' ')}</Body>
  );
}
