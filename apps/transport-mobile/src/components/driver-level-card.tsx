import type { DriverLevelProgress, MyDriverLevel } from '@vtp/shared-types';
import { Badge, Banner, Body, Card, Row, Subheading, useApi } from '@vtp/mobile-core';

const PROGRESS_LABELS: Record<DriverLevelProgress['key'], string> = {
  trips: 'Viajes',
  months: 'Meses con VTP',
  rating: 'Calificación',
};

/**
 * The independent driver's level and what the next one asks (ADR-075). It does not render for
 * anyone who is not an independent driver (the API answers 404) nor while there is no ladder.
 * Financing is mentioned only when the API sends it, that is, while the administrator has it on.
 */
export function DriverLevelCard() {
  const { data } = useApi<MyDriverLevel>('/me/driver-level');
  if (!data || !data.ladder.length) return null;
  const { level, next, metrics } = data;

  return (
    <Card>
      <Subheading>Mi nivel</Subheading>
      <Row>
        <Body>{level?.name ?? 'Sin nivel todavía'}</Body>
        {level ? (
          <Badge label={`${level.position + 1} de ${data.ladder.length}`} tone="neutral" />
        ) : null}
      </Row>
      {level?.benefits ? <Body muted>{level.benefits}</Body> : null}
      {level?.financing ? <Body>Con tu nivel puedes solicitar financiamiento.</Body> : null}
      {metrics.lateOnPayments ? (
        <Banner tone="warning">
          Tienes pagos atrasados a la plataforma. Ponte al día para subir de nivel.
        </Banner>
      ) : null}
      {metrics.suspended ? (
        <Banner tone="warning">
          Tu cuenta está en pausa por calificaciones bajas: mejora tu servicio para recuperar tu
          nivel.
        </Banner>
      ) : null}
      {next ? (
        <>
          <Body muted>Para llegar a {next.name}:</Body>
          {next.progress.map((p) => (
            <Body key={p.key}>
              {p.met ? '✓' : '•'} {PROGRESS_LABELS[p.key]}: {p.current.toLocaleString('es-VE')} de{' '}
              {p.required.toLocaleString('es-VE')}
            </Body>
          ))}
          {next.financing ? <Body muted>{next.name} da acceso a financiamiento.</Body> : null}
        </>
      ) : level ? (
        <Body muted>Estás en el nivel más alto.</Body>
      ) : null}
    </Card>
  );
}
