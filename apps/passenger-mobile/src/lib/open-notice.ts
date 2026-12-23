import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/** Opens the booking, taxi ride or trip pack a notice (or a tapped push) is about. */
export function openNotice(router: Router, data: Record<string, unknown>): void {
  if (typeof data.bookingId === 'string') router.push(`/booking/${data.bookingId}`);
  else if (typeof data.rideId === 'string') router.push(`/taxi/${data.rideId}`);
  else if (typeof data.tripPackId === 'string') router.push(`/trip-packs/${data.tripPackId}`);
}
