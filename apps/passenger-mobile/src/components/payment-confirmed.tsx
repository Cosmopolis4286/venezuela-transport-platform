import { Ionicons } from '@expo/vector-icons';
import { Card, useColors } from '@vtp/mobile-core';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { ReduceMotion, ZoomIn } from 'react-native-reanimated';
import { useT } from '@/i18n/use-t';

/**
 * True for a few seconds when a booking the passenger was looking at goes from held to confirmed
 * (the payment just went through). Opening an already confirmed booking does not trigger it.
 */
export function useJustConfirmed(status: string | undefined): boolean {
  const previous = useRef<string | undefined>(undefined);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const before = previous.current;
    previous.current = status;
    if (before === 'held' && status === 'confirmed') {
      setShown(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined,
      );
      const timer = setTimeout(() => setShown(false), 8000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [status]);
  return shown;
}

/** The moment after paying: a check that pops in and one line saying the ticket is ready. */
export function PaymentConfirmed() {
  const colors = useColors();
  const { t } = useT();
  return (
    <Card>
      <View accessibilityRole="alert" style={{ alignItems: 'center', gap: 8 }}>
        <Animated.View
          entering={ZoomIn.springify().damping(12).reduceMotion(ReduceMotion.System)}
          style={{
            width: 72,
            height: 72,
            borderRadius: 36,
            backgroundColor: colors.successSurface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="checkmark-circle" size={44} color={colors.success} />
        </Animated.View>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>
          {t.booking.confirmedTitle}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 15, textAlign: 'center' }}>
          {t.booking.confirmedHint}
        </Text>
      </View>
    </Card>
  );
}
