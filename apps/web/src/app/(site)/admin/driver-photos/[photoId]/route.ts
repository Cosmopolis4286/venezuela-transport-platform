import { proxyPhoto } from '@/lib/server/photo-proxy';

/** A driver's photo for platform reviewers (ADR-053). */
export async function GET(_: Request, { params }: RouteContext<'/admin/driver-photos/[photoId]'>) {
  const { photoId } = await params;
  return proxyPhoto(`/admin/driver-photos/${encodeURIComponent(photoId)}/file`);
}
