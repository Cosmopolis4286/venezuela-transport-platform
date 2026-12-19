import { proxyPhoto } from '@/lib/server/photo-proxy';

/** The photo of a road report, for moderators (ADR-137). */
export async function GET(
  _: Request,
  { params }: RouteContext<'/admin/road-reports/[reportId]/evidence'>,
) {
  const { reportId } = await params;
  return proxyPhoto(`/admin/road-reports/${encodeURIComponent(reportId)}/evidence`);
}
