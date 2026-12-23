import { proxyPhoto } from '@/lib/server/photo-proxy';

/** A company's paper for a platform reviewer; the API checks the role and audits the access. */
export async function GET(
  _: Request,
  { params }: RouteContext<'/admin/organizations/[organizationId]/documents/[documentId]/file'>,
) {
  const { organizationId, documentId } = await params;
  return proxyPhoto(
    `/admin/organizations/${encodeURIComponent(organizationId)}/documents/${encodeURIComponent(documentId)}/file`,
  );
}
