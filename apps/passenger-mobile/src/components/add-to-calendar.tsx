import { Banner, Body, Button, Card } from '@vtp/mobile-core';
import type { Booking } from '@vtp/shared-types';
import { createEventInCalendarAsync } from 'expo-calendar/legacy';
import { useState } from 'react';
import { Platform } from 'react-native';
import { useT } from '@/i18n/use-t';
import { tripCalendarEvent } from '@/lib/trip-calendar';

/**
 * "Agregar al calendario": opens the phone's own calendar form already filled in (departure to
 * arrival, boarding stop, reminders the day before and 2 hours before); the passenger reviews and
 * saves it. No calendar permission is asked and nothing is read from the calendar.
 */
export function AddToCalendar({ booking }: { booking: Booking }) {
  const { t } = useT();
  const [failed, setFailed] = useState(false);
  // The web build has no system calendar form.
  if (Platform.OS === 'web') return null;
  const add = async () => {
    setFailed(false);
    try {
      await createEventInCalendarAsync(
        tripCalendarEvent(
          booking,
          t.booking.calendarNotes(
            booking.code,
            booking.operator.tradeName ?? booking.operator.legalName,
          ),
        ),
      );
    } catch {
      setFailed(true);
    }
  };
  return (
    <Card>
      <Button
        variant="secondary"
        icon="calendar-outline"
        title={t.booking.addToCalendar}
        onPress={() => void add()}
      />
      <Body muted>{t.booking.calendarHint}</Body>
      {failed ? <Banner tone="error">{t.booking.calendarFailed}</Banner> : null}
    </Card>
  );
}
