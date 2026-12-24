import type { DispatchHistoryEntry } from '@vtp/shared-types';
import { ApiError, apiRequest } from '@/lib/server/api';

/** A departure's history as JSON, loaded when the dispatcher opens it. The API checks the role. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ organizationId: string }> },
): Promise<Response> {
  const { organizationId } = await params;
  const tripId = new URL(request.url).searchParams.get('tripId') ?? '';
  try {
    const history = await apiRequest<DispatchHistoryEntry[]>(
      `/organizations/${encodeURIComponent(organizationId)}/dispatch/history?tripId=${encodeURIComponent(tripId)}`,
    );
    return Response.json(history, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return new Response(null, { status: error instanceof ApiError ? error.status : 502 });
  }
}
