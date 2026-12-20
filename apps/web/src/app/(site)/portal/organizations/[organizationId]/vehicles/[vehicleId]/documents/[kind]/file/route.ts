import { proxyPhoto } from '@/lib/server/photo-proxy';

/** The scan of a vehicle paper, for the operator's members (ADR-161). */
export async function GET(
  _: Request,
  {
    params,
  }: RouteContext<'/portal/organizations/[organizationId]/vehicles/[vehicleId]/documents/[kind]/file'>,
) {
  const { organizationId, vehicleId, kind } = await params;
  return proxyPhoto(
    `/organizations/${encodeURIComponent(organizationId)}/vehicles/${encodeURIComponent(vehicleId)}/documents/${encodeURIComponent(kind)}/file`,
  );
}
