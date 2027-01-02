import { Body, spacing, useColors, Text } from '@vtp/mobile-core';
import { View } from 'react-native';
import { useT } from '@/i18n/use-t';

/**
 * The VenRuta-style trip line: hour, dot and dashed line, hour, and the two stops under it.
 * Shared by the driver's trips and the dispatcher's departures.
 */
export function TripTimeline({
  departs,
  arrives,
  from,
  to,
  extraDays = 0,
}: {
  departs: string;
  arrives: string;
  from: string;
  to: string;
  /** Days after departure the trip arrives (shows "+1"). */
  extraDays?: number;
}) {
  const colors = useColors();
  const time = { color: colors.text, fontSize: 24, fontWeight: '700' as const };
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Text style={time}>{departs}</Text>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand }} />
          <View
            style={{
              flex: 1,
              borderTopWidth: 1,
              borderStyle: 'dashed',
              borderColor: colors.border,
            }}
          />
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
        </View>
        <Text style={time}>
          {arrives}
          {extraDays > 0 ? (
            <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '400' }}>
              {' '}
              +{extraDays}
            </Text>
          ) : null}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
        <Body muted>{from}</Body>
        <Body muted>{to}</Body>
      </View>
    </View>
  );
}

/** The square initial of a line or route, left of its name. */
export function InitialTile({ name }: { name: string }) {
  const colors = useColors();
  return (
    <View
      style={{
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: colors.text, fontWeight: '700' }}>
        {name.trim().charAt(0).toUpperCase() || '?'}
      </Text>
    </View>
  );
}

/** The two ends of a ride joined by a dotted line, without hours (taxi and moto requests). */
export function RouteLine({ from, to, meet }: { from: string; to: string; meet?: string | null }) {
  const colors = useColors();
  const { t } = useT();
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand }} />
        <View
          style={{ flex: 1, borderTopWidth: 1, borderStyle: 'dashed', borderColor: colors.border }}
        />
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
        <Text style={{ color: colors.text, fontWeight: '600', flexShrink: 1 }}>{from}</Text>
        <Text style={{ color: colors.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' }}>
          {to}
        </Text>
      </View>
      {meet ? <Body muted>{t.driverCards.meet(meet)}</Body> : null}
    </View>
  );
}
