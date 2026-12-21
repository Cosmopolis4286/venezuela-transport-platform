/**
 * Phones that scan tickets (ADR-192). Each installation of the driver app has a random id; the
 * first phone of an account is trusted, any other waits for the line to approve it. Boardings
 * synced from a phone that is not trusted are accepted but reviewed; from a revoked one, rejected.
 */
export const FIELD_DEVICE_STATUSES = ['trusted', 'pending', 'revoked'] as const;
export type FieldDeviceStatus = (typeof FIELD_DEVICE_STATUSES)[number];

export const FIELD_DEVICE_STATUS_LABELS: Record<FieldDeviceStatus, string> = {
  trusted: 'Aprobado',
  pending: 'Por aprobar',
  revoked: 'Revocado',
};

/** Phones one account may have registered (pending included); more are not registered. */
export const MAX_FIELD_DEVICES_PER_USER = 5;

/** `GET /organizations/:id/field-devices` */
export interface FieldDevice {
  id: string;
  user: { id: string; name: string | null };
  label: string | null;
  status: FieldDeviceStatus;
  firstSeenAt: string;
  lastSeenAt: string;
  decidedAt: string | null;
}
