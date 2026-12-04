import { proxyPhoto } from '@/lib/server/photo-proxy';

/** A photo of one of the organization's drivers, for its reviewers (ADR-053). */
export async function GET(
  _: Request,
  { params }: RouteContext<'/portal/organizations/[organizationId]/driver-photos/[photoId]'>,
) {
  const { organizationId, photoId } = await params;
  return proxyPhoto(
    `/organizations/${encodeURIComponent(organizationId)}/driver-photos/${encodeURIComponent(photoId)}/file`,
  );
}
