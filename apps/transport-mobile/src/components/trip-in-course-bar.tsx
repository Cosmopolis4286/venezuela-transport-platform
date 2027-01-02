import { Ionicons } from '@expo/vector-icons';
import { PressableScale, Text, spacing, useColors } from '@vtp/mobile-core';
import type { DriverTrip } from '@vtp/shared-types';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * «Viaje en curso»: one tap from any screen back to the trip the driver is making (stops,
 * passengers, «Llegué»). Sits above the bottom bar; it does not replace anything.
 */
export function TripInCourseBar({
  trip,
  title,
  action,
  flush,
  onPress,
}: {
  trip: DriverTrip;
  title: string;
  action: string;
  /** The bottom bar is right below and already clears the phone's bottom edge. */
  flush: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${trip.from.name} → ${trip.to.name}. ${action}`}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        minHeight: 56,
        paddingHorizontal: spacing.lg,
        paddingTop: spacing.sm,
        paddingBottom: spacing.sm + (flush ? 0 : insets.bottom),
        backgroundColor: colors.primary,
      }}
    >
      <Ionicons name="navigate" size={22} color={colors.primaryText} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.primaryText, fontSize: 12, fontWeight: '600' }}>{title}</Text>
        <Text
          numberOfLines={1}
          style={{ color: colors.primaryText, fontSize: 16, fontWeight: '700' }}
        >
          {trip.from.name} → {trip.to.name}
        </Text>
      </View>
      <Text style={{ color: colors.primaryText, fontSize: 14, fontWeight: '700' }}>{action}</Text>
      <Ionicons name="chevron-forward" size={20} color={colors.primaryText} />
    </PressableScale>
  );
}
