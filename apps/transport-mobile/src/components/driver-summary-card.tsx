import { Body, Card, Segmented, Subheading, useApi, useColors, Text } from '@vtp/mobile-core';
import { DRIVER_SUMMARY_DAYS, type DriverSummary } from '@vtp/shared-types';
import { useState } from 'react';
import { View } from 'react-native';
import { useT } from '@/i18n/use-t';
import { barHeights, summaryLine } from '@/lib/driver-summary';

/** What the driver did in the last 7 or 30 days: trips and rides per day (ADR-151). */
export function DriverSummaryCard() {
  const colors = useColors();
  const { t, locale } = useT();
  const [days, setDays] = useState<'7' | '30'>('7');
  const summary = useApi<DriverSummary>(`/me/driving/summary?days=${days}`);
  const data = summary.data;
  // One bar per day: finished trips plus completed rides.
  const activity = data?.days.map((d) => d.trips + d.rides) ?? [];
  const heights = barHeights(activity);
  return (
    <Card>
      <Subheading>{t.driverCards.activity}</Subheading>
      <Segmented
        label={t.driverCards.period}
        options={DRIVER_SUMMARY_DAYS.map((d) => ({
          value: String(d) as '7' | '30',
          label: t.driverCards.days(d),
        }))}
        value={days}
        onChange={setDays}
      />
      {data ? (
        <>
          <Body>{summaryLine(data.totals, locale)}</Body>
          {activity.some((n) => n > 0) ? (
            <View
              accessibilityLabel={t.driverCards.perDay}
              style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 68 }}
            >
              {data.days.map((d, i) => (
                <View
                  key={d.date}
                  style={{
                    flex: 1,
                    height: heights[i],
                    borderRadius: 2,
                    backgroundColor: colors.primary,
                  }}
                />
              ))}
            </View>
          ) : null}
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            {data.from.slice(8)}/{data.from.slice(5, 7)} – {data.to.slice(8)}/{data.to.slice(5, 7)}
          </Text>
        </>
      ) : null}
    </Card>
  );
}
