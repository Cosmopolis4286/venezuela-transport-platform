import 'server-only';
import { connection } from 'next/server';

/**
 * The public address of the website (`PUBLIC_WEB_URL`, e.g. `https://app.example.com`), read when a
 * request arrives, not when the image is built: the same image serves any domain. Null when it is
 * not set or not a valid http(s) URL; then metadata falls back to relative links and the sitemap
 * and robots.txt say so instead of inventing a host.
 */
export async function siteOrigin(): Promise<URL | null> {
  await connection();
  const raw = process.env.PUBLIC_WEB_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? new URL(url.origin) : null;
  } catch {
    return null;
  }
}
