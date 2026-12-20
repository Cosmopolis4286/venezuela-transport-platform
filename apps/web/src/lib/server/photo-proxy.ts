import { apiFile } from './api';

/**
 * Streams a driver's photo (ADR-053) from the API to its reviewer. The API checks who may see
 * it; this only forwards the session token and the image, never cached.
 */
export async function proxyPhoto(path: string): Promise<Response> {
  const upstream = await apiFile(path);
  if (!upstream.ok || !upstream.body) {
    return new Response(upstream.status === 404 ? 'No encontrado' : 'No autorizado', {
      status: upstream.status === 404 ? 404 : 403,
    });
  }
  const headers = new Headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  const type = upstream.headers.get('content-type');
  if (type === 'image/jpeg' || type === 'image/png' || type === 'application/pdf') {
    headers.set('content-type', type);
  }
  return new Response(upstream.body, { status: 200, headers });
}
