import {
  ApiError,
  Banner,
  Body,
  Button,
  Card,
  Field,
  Heading,
  Screen,
  Segmented,
  Subheading,
  useApi,
  useAuth,
  useCurrentUser,
  userMessage,
} from '@vtp/mobile-core';
import {
  formatMoney,
  IDENTITY_DOCUMENT_TYPES,
  packFits,
  type Booking,
  type TripPack,
  type IdentityDocumentType,
  type PassengerInput,
  withServiceFee,
} from '@vtp/shared-types';
import * as Location from 'expo-location';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { PriceBreakdown } from '@/components/price-breakdown';
import { useT } from '@/i18n/use-t';
import { useBookingDraft } from '@/lib/booking-draft';
import { detailsForSeats } from '@/lib/booking-seats';
import { travelersToOffer } from '@/lib/saved-travelers';
import { clearSavedTravelers, saveTravelers, useSavedTravelers } from '@/lib/saved-travelers-store';

/** Name and ID of each traveller, then the seats are held. */
export default function PassengersScreen() {
  const user = useCurrentUser();
  const { api } = useAuth();
  const { trip, seats, details, saveDetails, clear, pickToken } = useBookingDraft();
  const { t, locale } = useT();
  const documentLabels: Record<IdentityDocumentType, string> = {
    V: 'V',
    E: 'E',
    P: t.passengers.passport,
  };
  // What was typed before survives losing a seat and choosing another (the draft keeps it).
  const [passengers, setPassengers] = useState<PassengerInput[]>(() =>
    detailsForSeats<PassengerInput>(
      seats,
      details,
      (index) => ({
        seatNumber: '',
        firstName: index === 0 ? (user.firstName ?? '') : '',
        lastName: index === 0 ? (user.lastName ?? '') : '',
        documentType: 'V',
        documentNumber: '',
      }),
      (person, seatNumber) => ({ ...person, seatNumber }),
    ),
  );
  useEffect(() => saveDetails(passengers), [passengers, saveDetails]);
  const [tooManyHolds, setTooManyHolds] = useState(false);
  const saved = useSavedTravelers();
  const [contactPhone, setContactPhone] = useState(user.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payWith, setPayWith] = useState<string | null>(null);
  // At the door (ADR-054): a landmark (the last one used is suggested) and, if shared, the location.
  const [atDoor, setAtDoor] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const mine = useApi<Booking[]>(trip?.doorPickupSurcharge ? '/me/bookings' : null);
  const lastReference = mine.data?.find((b) => b.pickup && b.pickup.reference !== '—')?.pickup
    ?.reference;
  const landmark = reference ?? lastReference ?? '';
  // Trip packs only pay suburban departures of operators that accept them (ADR-035).
  const packs = useApi<TripPack[]>(
    trip?.scope === 'suburban' && trip.acceptsTripPacks ? '/me/trip-packs' : null,
  );
  if (!trip || !seats.length) return <Redirect href="/" />;
  const usable = (packs.data ?? []).filter((pack) => packFits(pack, trip, seats.length));
  // A pack that fits is the default: it is what the passenger bought it for.
  const choice =
    payWith && (payWith === 'money' || usable.some((p) => p.id === payWith))
      ? payWith
      : (usable[0]?.id ?? 'money');
  const pack = usable.find((p) => p.id === choice) ?? null;
  // A door pickup is paid with money only; its surcharge goes on each passenger's fare.
  const door = atDoor && !pack && trip.doorPickupSurcharge !== null;
  const unitFare = Number(trip.fare!.amount) + (door ? Number(trip.doorPickupSurcharge ?? 0) : 0);
  const fares = (unitFare * passengers.length).toFixed(2);
  // Paying with money: the fares plus the platform's service fee (ADR-029).
  const total = formatMoney(
    withServiceFee(fares, trip.serviceFeeRate).total,
    trip.fare!.currency,
    locale,
  );
  const shareLocation = async () => {
    setLocationNote(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationNote(t.passengers.pickupLocationDenied);
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setLocationNote(t.passengers.pickupLocationShared);
    } catch {
      setLocationNote(t.passengers.pickupLocationDenied);
    }
  };

  const update = (index: number, patch: Partial<PassengerInput>) =>
    setPassengers((current) => current.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  // A saved person fills the first card that is still empty.
  const offered = travelersToOffer(saved, passengers);
  const emptyCard = passengers.findIndex((p) => !p.documentNumber.trim());
  const fillWith = (person: (typeof saved)[number]) =>
    update(emptyCard === -1 ? passengers.length - 1 : emptyCard, person);
  const complete =
    passengers.every(
      (p) => p.firstName.trim() && p.lastName.trim() && p.documentNumber.trim().length >= 4,
    ) &&
    (!door || landmark.trim().length >= 5);

  const hold = async () => {
    setBusy(true);
    setError(null);
    try {
      const booking = await api.request<Booking>('/bookings', {
        body: {
          scheduleId: trip.scheduleId,
          serviceDate: trip.serviceDate,
          fromStopId: trip.from.id,
          toStopId: trip.to.id,
          // Open tickets (empty seat) go without a seat: the API numbers them.
          passengers: passengers.map(({ seatNumber, ...rest }) =>
            seatNumber ? { seatNumber, ...rest } : rest,
          ),
          pickToken,
          ...(contactPhone.trim() ? { contactPhone: contactPhone.trim() } : {}),
          ...(pack ? { tripPackId: pack.id } : {}),
          ...(door ? { pickup: { reference: landmark.trim(), ...(coords ?? {}) } } : {}),
        },
      });
      saveTravelers(passengers);
      clear();
      // Back from the booking goes to the results, not to a seat map with stale selections.
      router.dismissTo('/results');
      router.push({ pathname: '/booking/[id]', params: { id: booking.id } });
    } catch (e) {
      setBusy(false);
      setTooManyHolds(false);
      if (e instanceof ApiError && e.reason === 'SEAT_TAKEN') {
        // Someone was faster: back to the map, which reloads and keeps the seats still free.
        router.back();
      } else if (e instanceof ApiError && e.reason === 'TOO_MANY_HOLDS') {
        setTooManyHolds(true);
        setError(t.passengers.tooManyHolds);
      } else if (e instanceof ApiError && e.code === 'CONFLICT' && !e.reason) {
        setError(t.passengers.notBookable);
      } else if (e instanceof ApiError && e.code === 'VALIDATION_FAILED') {
        setError(t.passengers.checkNames);
      } else {
        setError(userMessage(e));
      }
    }
  };

  return (
    <Screen>
      <Heading>{t.passengers.heading}</Heading>
      <Body muted>{t.passengers.intro}</Body>
      {offered.length ? (
        <Card>
          <Subheading>{t.passengers.savedHeading}</Subheading>
          {offered.map((person) => (
            <Button
              key={`${person.documentType}${person.documentNumber}`}
              variant="secondary"
              title={t.passengers.useSaved(`${person.firstName} ${person.lastName}`)}
              onPress={() => fillWith(person)}
            />
          ))}
          <Button variant="link" title={t.passengers.forgetSaved} onPress={clearSavedTravelers} />
        </Card>
      ) : null}
      {passengers.map((passenger, index) => (
        <Card key={passenger.seatNumber || `open-${index}`}>
          <Subheading>
            {passenger.seatNumber ? t.seat(passenger.seatNumber) : t.passengerN(index + 1)}
          </Subheading>
          <Field
            label={t.passengers.firstNames}
            autoCapitalize="words"
            autoComplete="given-name"
            textContentType="givenName"
            value={passenger.firstName}
            onChangeText={(firstName) => update(index, { firstName })}
          />
          <Field
            label={t.passengers.lastNames}
            autoCapitalize="words"
            autoComplete="family-name"
            textContentType="familyName"
            value={passenger.lastName}
            onChangeText={(lastName) => update(index, { lastName })}
          />
          <Segmented
            label={t.passengers.document}
            options={IDENTITY_DOCUMENT_TYPES.map((value) => ({
              value,
              label: documentLabels[value],
            }))}
            value={passenger.documentType}
            onChange={(documentType) => update(index, { documentType })}
          />
          <Field
            label={t.passengers.documentNumberFor(passenger.seatNumber || String(index + 1))}
            value={passenger.documentNumber}
            onChangeText={(documentNumber) => update(index, { documentNumber })}
            keyboardType={passenger.documentType === 'P' ? 'default' : 'number-pad'}
            autoCapitalize="characters"
            maxLength={20}
          />
        </Card>
      ))}
      <Field
        label={t.passengers.contactPhone}
        hint={t.passengers.contactHint}
        value={contactPhone}
        onChangeText={setContactPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        maxLength={20}
      />
      {usable.length ? (
        <Segmented
          label={t.passengers.payHow}
          options={[
            ...usable.map((p) => ({
              value: p.id,
              label: t.passengers.payPack(p.code, p.remaining),
            })),
            { value: 'money', label: t.passengers.payMoney(total) },
          ]}
          value={choice}
          onChange={setPayWith}
        />
      ) : null}
      {trip.doorPickupSurcharge && !pack ? (
        <Card>
          <Segmented
            label={t.passengers.pickupTitle}
            options={[
              { value: 'stop', label: t.passengers.pickupStop(trip.from.name) },
              {
                value: 'door',
                label: t.passengers.pickupDoor(
                  formatMoney(trip.doorPickupSurcharge, trip.fare!.currency, locale),
                ),
              },
            ]}
            value={atDoor ? 'door' : 'stop'}
            onChange={(value) => setAtDoor(value === 'door')}
          />
          {atDoor ? (
            <>
              <Field
                label={t.passengers.pickupReference}
                hint={t.passengers.pickupReferenceHint}
                value={landmark}
                onChangeText={setReference}
                maxLength={200}
              />
              <Button
                variant="secondary"
                title={t.passengers.pickupShareLocation}
                onPress={() => void shareLocation()}
              />
              {locationNote ? <Body muted>{locationNote}</Body> : null}
            </>
          ) : null}
        </Card>
      ) : null}
      {/* Paid with a pack: no fares and no service fee to show. */}
      {pack ? null : (
        <PriceBreakdown
          label={t.passengers.total}
          fares={fares}
          rate={trip.serviceFeeRate}
          currency={trip.fare!.currency}
        />
      )}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {tooManyHolds ? (
        <Button
          title={t.passengers.viewPending}
          variant="secondary"
          onPress={() => router.push('/bookings')}
        />
      ) : null}
      <Button
        title={pack ? t.passengers.bookWithPack : t.passengers.hold}
        loading={busy}
        disabled={!complete}
        onPress={() => void hold()}
      />
    </Screen>
  );
}
