import type { FieldDevice, FieldDeviceStatus } from '@vtp/shared-types';
import { normalizeSearch } from './trips';

const DAY = 24 * 60 * 60 * 1000;

/** A trusted phone nobody has used in this many days is worth a look (lost, replaced, left). */
export const STALE_AFTER_DAYS = 30;

export const daysSince = (iso: string, now: Date) =>
  Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY));

export const isStale = (device: FieldDevice, now: Date) =>
  device.status === 'trusted' && daysSince(device.lastSeenAt, now) >= STALE_AFTER_DAYS;

export function countByStatus(devices: readonly FieldDevice[]): Record<FieldDeviceStatus, number> {
  const counts: Record<FieldDeviceStatus, number> = { trusted: 0, pending: 0, revoked: 0 };
  for (const device of devices) counts[device.status] += 1;
  return counts;
}

export interface DevicePerson {
  userId: string;
  name: string;
  devices: FieldDevice[];
}

/**
 * Phones grouped by person (a driver with a new phone is one decision about one person), people
 * with a phone waiting first, then by name; each person's phones newest first.
 */
export function groupByPerson(devices: readonly FieldDevice[]): DevicePerson[] {
  const people = new Map<string, DevicePerson>();
  for (const device of devices) {
    const person = people.get(device.user.id) ?? {
      userId: device.user.id,
      name: device.user.name ?? 'Sin nombre',
      devices: [],
    };
    person.devices.push(device);
    people.set(device.user.id, person);
  }
  const waiting = (person: DevicePerson) => person.devices.some((d) => d.status === 'pending');
  return [...people.values()]
    .map((person) => ({
      ...person,
      devices: [...person.devices].sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt)),
    }))
    .sort((a, b) => Number(waiting(b)) - Number(waiting(a)) || a.name.localeCompare(b.name, 'es'));
}

/** Keeps the phones of the status and the people whose name matches (accents and case ignored). */
export function filterDevices(
  devices: readonly FieldDevice[],
  { status, q }: { status: FieldDeviceStatus | null; q: string },
): FieldDevice[] {
  const words = normalizeSearch(q).split(' ').filter(Boolean);
  return devices.filter((device) => {
    if (status && device.status !== status) return false;
    const name = normalizeSearch(device.user.name ?? '');
    return words.every((word) => name.includes(word));
  });
}
