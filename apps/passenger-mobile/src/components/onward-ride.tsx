import { Body, Button, Card, Subheading, useApi } from '@vtp/mobile-core';
import type { StopSummary, TaxiTerminal } from '@vtp/shared-types';
import { router } from 'expo-router';
import { TerminalAvailabilityNote } from '@/components/terminal-availability';
import { useT } from '@/i18n/use-t';

/**
 * The last leg after the bus (ADR-313): when the trip ends at a terminal that taxi or motorcycle
 * lines serve, offers to ask for one right there, with how many are near. Nothing elsewhere.
 */
export function OnwardRide({ stop }: { stop: StopSummary }) {
  const { t } = useT();
  const terminals = useApi<TaxiTerminal[]>('/taxi/terminals', { auth: false, cache: true });
  if (!terminals.data?.some((terminal) => terminal.id === stop.id)) return null;
  return (
    <Card>
      <Subheading>{t.onward.title(stop.name)}</Subheading>
      <Body>{t.onward.body}</Body>
      <TerminalAvailabilityNote stopId={stop.id} />
      <Button
        title={t.onward.ask}
        onPress={() => router.push({ pathname: '/taxi', params: { terminal: stop.id } })}
      />
    </Card>
  );
}
