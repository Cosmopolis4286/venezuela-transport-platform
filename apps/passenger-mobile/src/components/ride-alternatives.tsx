import { Body, Button, Card, Subheading } from '@vtp/mobile-core';
import {
  formatMoney,
  networkClock,
  todayInVenezuela,
  type TaxiRide,
} from '@vtp/shared-types';
import { router } from 'expo-router';
import { useT } from '@/i18n/use-t';
import { useSearch } from '@/lib/search-context';

/**
 * A stretch request nobody took (or has not been taken for a few minutes): the next scheduled
 * departures of the same two stops, and a button that opens the usual departure search with
 * them already chosen (ADR-318).
 */
export function RideAlternatives({ ride }: { ride: TaxiRide }) {
  const { t, locale } = useT();
  const { setStop, setDate, setScope } = useSearch();
  const alternatives = ride.alternatives;
  if (!alternatives?.departures.length || !ride.from || !ride.to) return null;
  const from = ride.from;
  const to = ride.to;
  const day = alternatives.date === todayInVenezuela() ? t.taxi.altToday : t.taxi.altTomorrow;
  return (
    <Card>
      <Subheading>{t.taxi.altTitle}</Subheading>
      <Body muted>{t.taxi.altIntro}</Body>
      {alternatives.departures.map((d) => (
        <Body key={`${d.scheduleId}-${d.departsAt}`}>
          {t.taxi.altLine(
            day,
            networkClock(d.departsAt),
            d.operatorName,
            d.fare ? formatMoney(d.fare.amount, d.fare.currency, locale) : null,
          )}
        </Body>
      ))}
      <Button
        title={t.taxi.altAction}
        onPress={() => {
          setStop('from', from);
          setStop('to', to);
          setDate(alternatives.date);
          setScope('interurban');
          router.push('/results');
        }}
      />
    </Card>
  );
}
