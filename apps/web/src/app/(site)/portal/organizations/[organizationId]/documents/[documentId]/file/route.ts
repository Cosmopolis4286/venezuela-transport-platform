import { proxyPhoto } from '@/lib/server/photo-proxy';

/** One of the line's own papers, for its managers (ADR-204). */
export async function GET(
  _: Request,
  { params }: RouteContext<'/portal/organizations/[organizationId]/documents/[documentId]/file'>,
) {
  const { organizationId, documentId } = await params;
  return proxyPhoto(
    `/organizations/${encodeURIComponent(organizationId)}/documents/${encodeURIComponent(documentId)}/file`,
  );
}
