import { Badge, Text, spacing, useColors, useShadow } from '@vtp/mobile-core';
import { daysBetween, localTime, longDate, type Booking } from '@vtp/shared-types';
import { View } from 'react-native';
import { useT } from '@/i18n/use-t';
import { BOOKING_TONE } from '@/lib/booking-labels';

/**
 * The top of the booking, like a boarding pass: where from and to, when, with whom, the status,
 * and the code to quote at the window. The tickets with their QR come right after it.
 */
export function BookingHero({
  booking,
  status,
}: {
  booking: Booking;
  status: keyof typeof BOOKING_TONE;
}) {
  const { t, shared, locale } = useT();
  const colors = useColors();
  const shadow = useShadow('raised');
  const extraDays = daysBetween(booking.trip.departsAt, booking.trip.arrivesAt);
  const open = booking.trip.headwayMinutes !== null;
  const soft = { color: colors.brandText, opacity: 0.75 } as const;
  return (
    <View
      style={[
        shadow,
        { backgroundColor: colors.brand, borderRadius: 24, padding: spacing.lg, gap: spacing.md },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Text style={[soft, { flex: 1, fontSize: 13, fontWeight: '600' }]} numberOfLines={1}>
          {booking.operator.tradeName ?? booking.operator.legalName} ·{' '}
          {shared.serviceClass[booking.trip.serviceClass]}
        </Text>
        <Badge label={shared.bookingStatus[status]} tone={BOOKING_TONE[status]} />
      </View>
      <Text
        accessibilityRole="header"
        style={{ color: colors.brandText, fontSize: 26, fontWeight: '800' }}
      >
        {booking.from.city} → {booking.to.city}
      </Text>
      <Text style={soft}>
        {booking.from.name} → {booking.to.name}
      </Text>
      <View style={{ gap: 2 }}>
        <Text style={{ color: colors.brandText, fontSize: 16, fontWeight: '700' }}>
          {longDate(booking.trip.departsAt, locale)}
        </Text>
        <Text style={{ color: colors.brandText, fontSize: 16 }}>
          {open
            ? t.booking.openRange(
                localTime(booking.trip.departsAt),
                localTime(booking.trip.arrivesAt),
              )
            : `${localTime(booking.trip.departsAt)} → ${localTime(booking.trip.arrivesAt)}${
                extraDays ? t.dayOffset(extraDays) : ''
              }`}
        </Text>
      </View>
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: 'rgba(255,255,255,0.25)',
          borderStyle: 'dashed',
          paddingTop: spacing.md,
          gap: 2,
        }}
      >
        <Text style={[soft, { fontSize: 12, fontWeight: '600' }]}>{t.booking.code}</Text>
        <Text
          accessibilityLabel={t.booking.codeA11y(booking.code)}
          selectable
          style={{ color: colors.brandText, fontSize: 28, fontWeight: '800', letterSpacing: 2 }}
        >
          {booking.code}
        </Text>
      </View>
    </View>
  );
}
