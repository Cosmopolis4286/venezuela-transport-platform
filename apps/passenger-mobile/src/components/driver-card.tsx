import { AuthImage, Body, Button, Card, Heading, Subheading } from '@vtp/mobile-core';
import { localTime, longDate, SHARED_MESSAGES, type Booking } from '@vtp/shared-types';
import { Share, View } from 'react-native';
import { useT } from '@/i18n/use-t';

/**
 * "Vecino verificado" (ADR-053): who drives and in what, so the passenger checks before getting
 * in, and a way to share the trip (WhatsApp or any app) with family.
 */
export function DriverCard({ booking }: { booking: Booking }) {
  const { t, locale } = useT();
  const { driver, vehicle } = booking.trip;
  const car = vehicle ? t.booking.driverCar(vehicle.plate, vehicle.label) : null;
  const share = () =>
    void Share.share({
      message: t.booking.shareTripMessage(
        booking.route.name,
        `${longDate(booking.trip.departsAt, locale)} ${localTime(booking.trip.departsAt)}`,
        driver?.name ?? null,
        car,
        booking.code,
      ),
    }).catch(() => undefined);
  return (
    <Card>
      <Subheading>{t.booking.driverTitle}</Subheading>
      {driver ? (
        <View style={{ alignItems: 'center', gap: 8 }}>
          {driver.photo ? (
            <AuthImage
              path={`/me/bookings/${booking.id}/driver-photo`}
              size={120}
              accessibilityLabel={t.booking.driverPhotoA11y(driver.name)}
            />
          ) : null}
          <Heading>{driver.name}</Heading>
          {car ? <Body>{car}</Body> : null}
          {vehicle && vehicle.amenities.length > 0 ? (
            <Body muted>
              {t.booking.vehicleAmenities(
                vehicle.amenities.map((a) => SHARED_MESSAGES[locale].vehicleAmenity[a]).join(' · '),
              )}
            </Body>
          ) : null}
          <Body>
            {driver.rating.average !== null
              ? t.booking.driverRating(driver.rating.average, driver.rating.count)
              : t.booking.driverNew}
          </Body>
          <Body muted>{t.booking.driverCheck}</Body>
        </View>
      ) : (
        <Body muted>{t.booking.driverPending}</Body>
      )}
      <Button variant="secondary" title={t.booking.shareTrip} onPress={share} />
    </Card>
  );
}
