import { Ionicons } from '@expo/vector-icons';
import { PressableScale, Text, spacing, useColors } from '@vtp/mobile-core';
import { View } from 'react-native';

/** A count with big − and + buttons (free seats, passengers): faster and harder to miss than a row of numbers. From 1 up to `max`. */
export function CountStepper({
  value,
  max,
  onChange,
  fewer,
  more,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
  fewer: string;
  more: string;
}) {
  const colors = useColors();
  const button = (name: 'remove' | 'add', label: string, disabled: boolean, next: number) => (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onChange(next)}
      style={{
        width: 56,
        height: 56,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: disabled ? colors.surface : colors.primary,
      }}
    >
      <Ionicons name={name} size={28} color={disabled ? colors.faint : '#ffffff'} />
    </PressableScale>
  );
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: spacing.lg,
      }}
    >
      {button('remove', fewer, value <= 1, value - 1)}
      <Text
        accessibilityLiveRegion="polite"
        style={{ color: colors.text, fontSize: 40, fontWeight: '800' }}
      >
        {value}
      </Text>
      {button('add', more, value >= max, value + 1)}
    </View>
  );
}
