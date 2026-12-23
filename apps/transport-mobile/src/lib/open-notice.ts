import type { useRouter } from 'expo-router';

type Router = ReturnType<typeof useRouter>;

/** Opens the trip or the taxi board a notice (or a tapped push) is about. */
export function openNotice(router: Router, data: Record<string, unknown>): void {
  if (typeof data.tripId === 'string') router.push(`/trip/${data.tripId}`);
  else if (typeof data.rideId === 'string') router.push('/taxi');
}
