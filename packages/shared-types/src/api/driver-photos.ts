/**
 * The driver's photo ("Vecino verificado", ADR-053): a selfie taken in the transport app, shown to
 * the passengers of the driver's trips once a reviewer approved it.
 */

export const DRIVER_PHOTO_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type DriverPhotoStatus = (typeof DRIVER_PHOTO_STATUSES)[number];

export const DRIVER_PHOTO_STATUS_LABELS: Record<DriverPhotoStatus, string> = {
  pending: 'En revisión',
  approved: 'Aprobada',
  rejected: 'Rechazada',
};

export interface DriverPhoto {
  id: string;
  status: DriverPhotoStatus;
  /** Why it was rejected, shown to the driver. */
  rejectionReason: string | null;
  uploadedAt: string;
  reviewedAt: string | null;
}

/** `GET /me/driver-photo` and `PUT /me/driver-photo` (multipart `file`, JPG or PNG). */
export interface MyDriverPhoto {
  /** The approved photo passengers see; null until one is approved. */
  approved: DriverPhoto | null;
  /** The last one sent: in review, or rejected with the reason. Null when none is waiting. */
  latest: DriverPhoto | null;
}

/**
 * A photo waiting for review: `GET /admin/driver-photos` (platform staff) or
 * `GET /organizations/:id/driver-photos` (the driver's company, `members.manage`).
 */
export interface DriverPhotoForReview extends DriverPhoto {
  driver: { userId: string; firstName: string | null; lastName: string | null };
  /** Whether a photo of this driver was approved before (this one would replace it). */
  replacesApproved: boolean;
}

/** `POST …/driver-photos/:photoId/review` */
export interface ReviewDriverPhotoRequest {
  decision: 'approve' | 'reject';
  /** Required to reject; shown to the driver. */
  reason?: string;
}
