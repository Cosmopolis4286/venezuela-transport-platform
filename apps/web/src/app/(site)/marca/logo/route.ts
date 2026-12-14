import { apiFile } from '@/lib/server/api';

/**
 * The logo the administrator uploaded (ADR-120). The browser never talks to the API, so the web
 * hands the image over; the address carries `?v=` and changes with every new logo.
 */
export async function GET() {
  try {
    const upstream = await apiFile('/site/brand/logo');
    if (!upstream.ok || !upstream.body) return new Response(null, { status: 404 });
    const type = upstream.headers.get('content-type');
    return new Response(upstream.body, {
      headers: {
        'content-type': type === 'image/jpeg' ? type : 'image/png',
        'cache-control': 'public, max-age=3600',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
