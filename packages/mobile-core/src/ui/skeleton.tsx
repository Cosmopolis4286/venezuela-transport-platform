import { useEffect } from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useI18n } from '../i18n/i18n-context';
import { radius, spacing, useColors } from './theme';

/** A grey block that pulses while the real content loads (instead of a lone spinner). */
export function Skeleton({
  width = '100%',
  height = 14,
  round = 6,
}: {
  width?: DimensionValue;
  height?: number;
  round?: number;
}) {
  const colors = useColors();
  const opacity = useSharedValue(1);
  useEffect(() => {
    // Reanimated shared values are written through `.value` by design.
    opacity.value = withRepeat(
      withTiming(0.45, {
        duration: 800,
        easing: Easing.inOut(Easing.ease),
        reduceMotion: ReduceMotion.System,
      }),
      -1,
      true,
      undefined,
      ReduceMotion.System,
    );
  }, [opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      style={[animated, { width, height, borderRadius: round, backgroundColor: colors.border }]}
    />
  );
}

/** The outline of a card of a list (a title, two lines and a button) while it loads. */
export function SkeletonCard() {
  const colors = useColors();
  return (
    <View
      style={{
        borderWidth: 1,
        borderRadius: radius,
        padding: spacing.lg,
        gap: spacing.md,
        backgroundColor: colors.card,
        borderColor: colors.border,
      }}
    >
      <Skeleton width="55%" height={18} />
      <Skeleton width="90%" />
      <Skeleton width="70%" />
      <Skeleton height={40} round={radius} />
    </View>
  );
}

/** A few card outlines for a screen that is loading its list. Read out as "Loading". */
export function SkeletonList({ count = 3 }: { count?: number }) {
  const { core } = useI18n();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={core.connection.loading}
      style={{ gap: spacing.lg }}
    >
      {Array.from({ length: count }, (_, index) => (
        <SkeletonCard key={index} />
      ))}
    </View>
  );
}
