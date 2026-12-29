import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/i18n-context';
import { spacing, useColors } from './theme';
import { Text } from './text';

/** True while the phone has no internet (unknown counts as online: never a false alarm). */
export function useOffline(): boolean {
  const [offline, setOffline] = useState(false);
  useEffect(
    () =>
      NetInfo.addEventListener((state) =>
        setOffline(state.isConnected === false || state.isInternetReachable === false),
      ),
    [],
  );
  return offline;
}

/**
 * A strip at the foot of the screen with the connection state. `saves`: the app keeps what the
 * person records and sends it later (the drivers' app), so it says so. `pending`: how many
 * records still wait to be sent, shown even when the signal is back until they are gone.
 * `flush`: the bottom bar is right below, so no extra room for the phone's bottom edge.
 */
export function ConnectionBar({
  saves = false,
  pending = 0,
  flush = false,
}: {
  saves?: boolean;
  pending?: number;
  /** Sits right above the bottom bar, which already clears the phone's bottom edge. */
  flush?: boolean;
}) {
  const offline = useOffline();
  const colors = useColors();
  const { core } = useI18n();
  const insets = useSafeAreaInsets();
  if (!offline && pending === 0) return null;
  const text = offline
    ? [
        saves ? core.connection.offlineSaving : core.connection.offline,
        pending ? core.connection.pending(pending) : null,
      ]
        .filter(Boolean)
        .join(' ')
    : core.connection.pending(pending);
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        backgroundColor: offline ? colors.warningSurface : colors.surface,
        borderTopWidth: 1,
        borderColor: offline ? colors.warning : colors.border,
        paddingHorizontal: spacing.lg,
        paddingTop: spacing.sm,
        paddingBottom: spacing.sm + (flush ? 0 : insets.bottom),
      }}
    >
      <Text
        style={{ color: offline ? colors.warning : colors.text, fontSize: 13, fontWeight: '500' }}
      >
        {text}
      </Text>
    </View>
  );
}
