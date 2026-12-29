import { View } from 'react-native';
import { spacing, useColors } from './theme';
import { Text } from './text';

export interface Bar {
  label: string;
  value: number;
  /** The figure written over the bar (with its currency). */
  text: string;
}

/**
 * Vertical bars, one per day: how much came in each day. Plain views (no chart library), with a
 * label under the bar and the amount over it when there are few bars. Screen readers get one
 * line with the period's figures instead of a picture.
 */
export function BarChart({
  bars,
  accessibilityLabel,
  height = 120,
}: {
  bars: Bar[];
  accessibilityLabel: string;
  height?: number;
}) {
  const colors = useColors();
  const max = Math.max(...bars.map((bar) => bar.value), 0);
  const showValues = bars.length <= 8;
  const labelEvery = Math.max(1, Math.ceil(bars.length / 7));
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${accessibilityLabel}: ${bars
        .filter((bar) => bar.value > 0)
        .map((bar) => `${bar.label} ${bar.text}`)
        .join(', ')}`}
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: height + 42 }}
    >
      {bars.map((bar, index) => (
        <View
          key={`${bar.label}-${index}`}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 2 }}
        >
          <Text rigid style={{ color: colors.muted, fontSize: 12, height: 17 }} numberOfLines={1}>
            {showValues && bar.value > 0 ? bar.text : ''}
          </Text>
          <View
            style={{
              width: '70%',
              maxWidth: 28,
              height: max > 0 ? Math.max((bar.value / max) * height, bar.value > 0 ? 4 : 0) : 0,
              borderTopLeftRadius: 6,
              borderTopRightRadius: 6,
              backgroundColor: colors.primary,
              opacity: 0.85,
            }}
          />
          <Text rigid style={{ color: colors.muted, fontSize: 12, height: 17 }} numberOfLines={1}>
            {index % labelEvery === 0 ? bar.label : ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Horizontal bars with a name and a figure each (by payment method, by route). */
export function HBarList({ rows }: { rows: Bar[] }) {
  const colors = useColors();
  const max = Math.max(...rows.map((row) => row.value), 0);
  return (
    <View style={{ gap: spacing.sm }}>
      {rows.map((row) => (
        <View key={row.label} style={{ gap: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
            <Text style={{ color: colors.text, fontSize: 14, flexShrink: 1 }}>{row.label}</Text>
            <Text style={{ color: colors.muted, fontSize: 14 }}>{row.text}</Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surface }}>
            <View
              style={{
                height: 8,
                borderRadius: 4,
                backgroundColor: colors.primary,
                opacity: 0.85,
                width: `${max > 0 ? Math.min(100, Math.max((row.value / max) * 100, row.value > 0 ? 3 : 0)) : 0}%`,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}
