import { INTL_LOCALES, type Locale, type MyDriverLevel } from '@vtp/shared-types';
import { Badge, Banner, Body, Card, Row, Subheading, useApi } from '@vtp/mobile-core';
import { useT } from '@/i18n/use-t';

/**
 * The independent driver's level and what the next one asks (ADR-075). It does not render for
 * anyone who is not an independent driver (the API answers 404) nor while there is no ladder.
 * Financing is mentioned only when the API sends it, that is, while the administrator has it on.
 */
export function DriverLevelCard() {
  const { t, locale } = useT();
  const c = t.driverCards;
  const intl = INTL_LOCALES[locale];
  const number = (n: number) => n.toLocaleString(intl);
  const { data } = useApi<MyDriverLevel>('/me/driver-level');
  if (!data || !data.ladder.length) return null;
  const { level, next, held, projection, history } = data;

  return (
    <Card>
      <Subheading>{c.levelTitle}</Subheading>
      <Row>
        <Body>{level?.name ?? c.noLevel}</Body>
        {level ? (
          <Badge label={c.levelOf(level.position + 1, data.ladder.length)} tone="neutral" />
        ) : null}
      </Row>
      {level?.benefits ? <Body muted>{level.benefits}</Body> : null}
      {level?.financing ? <Body>{c.financing}</Body> : null}
      {level && Number(level.commissionDiscount) > 0 ? (
        <Body>{c.discount(number(Number(level.commissionDiscount)))}</Body>
      ) : null}
      {held ? <Banner tone="warning">{c.held[held]}</Banner> : null}
      {next ? (
        <>
          <Body muted>{c.toReach(next.name)}</Body>
          {next.progress.map((p) => (
            <Body key={p.key}>
              {p.met ? '✓' : '•'}{' '}
              {c.progressLine(c.progress[p.key], number(p.current), number(p.required))}
            </Body>
          ))}
          {Number(next.commissionDiscount) > 0 ? (
            <Body muted>{c.nextDiscount(next.name, number(Number(next.commissionDiscount)))}</Body>
          ) : null}
          {next.financing ? <Body muted>{c.nextFinancing(next.name)}</Body> : null}
          {projection ? <Body muted>{projectionText(projection, t, locale)}</Body> : null}
        </>
      ) : level ? (
        <Body muted>{c.top}</Body>
      ) : null}
      {history.length > 1 ? (
        <>
          <Body muted>{c.lastChanges}</Body>
          {history.slice(0, 4).map((h) => (
            <Body key={h.at}>
              {new Date(h.at).toLocaleDateString(intl, { day: 'numeric', month: 'short' })}:{' '}
              {h.from ? `${h.from} → ` : ''}
              {h.to ?? c.noneLevel}
            </Body>
          ))}
        </>
      ) : null}
    </Card>
  );
}

function projectionText(
  p: NonNullable<MyDriverLevel['projection']>,
  t: ReturnType<typeof useT>['t'],
  locale: Locale,
): string {
  if (p.estimatedOn) {
    const day = new Date(`${p.estimatedOn}T12:00:00`).toLocaleDateString(INTL_LOCALES[locale], {
      day: 'numeric',
      month: 'long',
    });
    return p.needsRatings ? t.driverCards.projectionRatings(day) : t.driverCards.projection(day);
  }
  return p.needsRatings ? t.driverCards.projectionNeedsRatings : t.driverCards.projectionStart;
}
