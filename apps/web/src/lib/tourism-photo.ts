import { publicEnv } from '@/lib/env';

/** An offer's photo as a browser can load it: our own uploads live on the API's address. */
export function photoSrc(url: string): string {
  if (!url.startsWith('/api/')) return url;
  return publicEnv.NEXT_PUBLIC_API_BASE_URL.replace(/\/api\/v1\/?$/, '') + url;
}
