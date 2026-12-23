import type { TaxiDispatchBoard } from '@vtp/shared-types';
import { ApiError, apiRequest } from '@/lib/server/api';

/**
 * The dispatchers' board as JSON, for the page to refresh only this part every few seconds
 * instead of re-rendering the whole page. The API checks `operations.dispatch` on every call.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ organizationId: string }> },
): Promise<Response> {
  const { organizationId } = await params;
  try {
    const board = await apiRequest<TaxiDispatchBoard>(
      `/organizations/${encodeURIComponent(organizationId)}/taxi`,
    );
    return Response.json(board, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return new Response(null, { status: error instanceof ApiError ? error.status : 502 });
  }
}
