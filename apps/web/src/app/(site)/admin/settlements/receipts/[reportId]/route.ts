import { proxyPhoto } from '@/lib/server/photo-proxy';

/** The proof of transfer a driver attached to a debt payment, for finance (ADR-162). */
export async function GET(
  _: Request,
  { params }: RouteContext<'/admin/settlements/receipts/[reportId]'>,
) {
  const { reportId } = await params;
  return proxyPhoto(`/admin/driver-debt-reports/${encodeURIComponent(reportId)}/receipt`);
}
