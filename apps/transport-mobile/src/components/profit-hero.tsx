import { Text, spacing, useColors, useShadow } from '@vtp/mobile-core';
import {
  formatPaymentAmount,
  type Currency,
  type Locale,
  type ProfitFigures,
} from '@vtp/shared-types';
import { View } from 'react-native';
import { MESSAGES } from '@/i18n/messages';
import { changePercent, incomeOf, marginPercent } from '@/lib/profit-insights';

/** A small figure with its caption, inside the hero. */
function Figure({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={{ color: colors.brandText, opacity: 0.7, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: colors.brandText, fontSize: 18, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

/**
 * What the driver kept in one currency, big, with how it compares with the period before, the
 * share of the income kept, and what came in and went out.
 */
export function ProfitHero({
  figures,
  previous,
  days,
  locale,
}: {
  figures: ProfitFigures;
  /** The same currency in the period before; undefined when there was none. */
  previous: ProfitFigures | undefined;
  days: number;
  locale: Locale;
}) {
  const colors = useColors();
  const shadow = useShadow('raised');
  const t = MESSAGES[locale].profit;
  const money = (amount: string) =>
    formatPaymentAmount(amount, figures.currency as Currency, locale);
  const change = changePercent(figures.net, previous?.net);
  const margin = marginPercent(figures);
  const negative = Number(figures.net) < 0;
  return (
    <View
      accessible
      accessibilityLabel={`${t.left(figures.currency)}: ${money(figures.net)}`}
      style={[
        shadow,
        {
          backgroundColor: colors.brand,
          borderRadius: 24,
          padding: spacing.lg,
          gap: spacing.md,
        },
      ]}
    >
      <Text style={{ color: colors.brandText, opacity: 0.75, fontSize: 14, fontWeight: '600' }}>
        {t.left(figures.currency)}
      </Text>
      <Text
        rigid
        adjustsFontSizeToFit
        numberOfLines={1}
        style={{
          color: negative ? '#fca5a5' : colors.brandText,
          fontSize: 38,
          fontWeight: '800',
        }}
      >
        {money(figures.net)}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {change !== null ? (
          <View
            style={{
              borderRadius: 999,
              paddingHorizontal: 10,
              paddingVertical: 4,
              backgroundColor: change >= 0 ? '#14532d' : '#7f1d1d',
            }}
          >
            <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
              {t.vsPrevious(change, days)}
            </Text>
          </View>
        ) : null}
        {margin !== null && margin > 0 ? (
          <View
            style={{
              borderRadius: 999,
              paddingHorizontal: 10,
              paddingVertical: 4,
              backgroundColor: 'rgba(255,255,255,0.16)',
            }}
          >
            <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
              {t.margin(margin)}
            </Text>
          </View>
        ) : null}
      </View>
      <View
        style={{
          flexDirection: 'row',
          gap: spacing.md,
          borderTopWidth: 1,
          borderTopColor: 'rgba(255,255,255,0.18)',
          paddingTop: spacing.md,
        }}
      >
        <Figure label={t.income} value={money(incomeOf(figures).toFixed(2))} />
        <Figure label={t.spent} value={money(figures.expenses)} />
      </View>
    </View>
  );
}
