import type { PassengerInput, TripAvailability } from '@vtp/shared-types';
import { getRandomBytes } from 'expo-crypto';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/** Random token that names this purchase in the seat picks (ADR-175). */
function newPickToken(): string {
  return Array.from(getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

interface BookingDraft {
  /** Sent with the seat picks and the booking so the booking takes the picks over. */
  pickToken: string;
  /** The departure being booked, as last loaded on the seat screen. */
  trip: TripAvailability | null;
  seats: string[];
  /** What was typed for each passenger, kept if the seats are lost and chosen again. */
  details: PassengerInput[];
  saveDetails: (details: PassengerInput[]) => void;
  start: (trip: TripAvailability, seats: string[]) => void;
  clear: () => void;
}

const BookingDraftContext = createContext<BookingDraft | null>(null);

/** Seats chosen on the map and the people typed for them, carried between the two screens. */
export function BookingDraftProvider({ children }: { children: ReactNode }) {
  const [trip, setTrip] = useState<TripAvailability | null>(null);
  const [seats, setSeats] = useState<string[]>([]);
  const [details, setDetails] = useState<PassengerInput[]>([]);
  const [pickToken, setPickToken] = useState(newPickToken);
  // Stable, so effects that depend on it do not run again with every typed letter.
  const clear = useCallback(() => {
    setTrip(null);
    setSeats([]);
    setDetails([]);
    setPickToken(newPickToken());
  }, []);
  const value = useMemo<BookingDraft>(
    () => ({
      pickToken,
      trip,
      seats,
      details,
      saveDetails: setDetails,
      start: (next, chosen) => {
        setTrip(next);
        setSeats(chosen);
      },
      clear,
    }),
    [pickToken, trip, seats, details, clear],
  );
  return <BookingDraftContext.Provider value={value}>{children}</BookingDraftContext.Provider>;
}

export function useBookingDraft(): BookingDraft {
  const value = useContext(BookingDraftContext);
  if (!value) throw new Error('useBookingDraft must be used inside <BookingDraftProvider>');
  return value;
}
