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
  const { level, next, held, projection, history } = data;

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
      {level && Number(level.commissionDiscount) > 0 ? (
        <Body>
          Pagas {Number(level.commissionDiscount).toLocaleString('es-VE')} puntos menos de comisión
          en tus viajes.
        </Body>
      ) : null}
      {held ? <Banner tone="warning">{HELD_TEXT[held]}</Banner> : null}
      {next ? (
        <>
          <Body muted>Para llegar a {next.name}:</Body>
          {next.progress.map((p) => (
            <Body key={p.key}>
              {p.met ? '✓' : '•'} {PROGRESS_LABELS[p.key]}: {p.current.toLocaleString('es-VE')} de{' '}
              {p.required.toLocaleString('es-VE')}
            </Body>
          ))}
          {Number(next.commissionDiscount) > 0 ? (
            <Body muted>
              {next.name}: {Number(next.commissionDiscount).toLocaleString('es-VE')} puntos menos de
              comisión.
            </Body>
          ) : null}
          {next.financing ? <Body muted>{next.name} da acceso a financiamiento.</Body> : null}
          {projection ? <Body muted>{projectionText(projection)}</Body> : null}
        </>
      ) : level ? (
        <Body muted>Estás en el nivel más alto.</Body>
      ) : null}
      {history.length > 1 ? (
        <>
          <Body muted>Tus últimos cambios:</Body>
          {history.slice(0, 4).map((h) => (
            <Body key={h.at}>
              {new Date(h.at).toLocaleDateString('es-VE', { day: 'numeric', month: 'short' })}:{' '}
              {h.from ? `${h.from} → ` : ''}
              {h.to ?? 'sin nivel'}
            </Body>
          ))}
        </>
      ) : null}
    </Card>
  );
}

const HELD_TEXT: Record<NonNullable<MyDriverLevel['held']>, string> = {
  late: 'Tienes pagos atrasados a la plataforma. Ponte al día para recuperar tu nivel.',
  documents:
    'Tu licencia o tu certificado médico está vencido. Renuévalo en Documentos para recuperar tu nivel.',
  suspended:
    'Tu cuenta está en pausa por calificaciones bajas: mejora tu servicio para recuperar tu nivel.',
};

function projectionText(p: NonNullable<MyDriverLevel['projection']>): string {
  if (p.estimatedOn) {
    const day = new Date(`${p.estimatedOn}T12:00:00`).toLocaleDateString('es-VE', {
      day: 'numeric',
      month: 'long',
    });
    return p.needsRatings
      ? `Con tu ritmo, llegarías a los viajes y meses hacia el ${day}; la calificación depende de tus pasajeros.`
      : `Con tu ritmo, llegarías hacia el ${day}.`;
  }
  return p.needsRatings
    ? 'La calificación depende de tus pasajeros: mejora tu servicio para subir.'
    : 'Haz tus primeros viajes y te decimos cuándo llegarías.';
}
