import 'server-only';
import { publicEnv } from '../env';

/**
 * Server-side API base URL. Defaults to the public one; set API_INTERNAL_BASE_URL when the web
 * server reaches the API through a private address (e.g. `http://api:4000/api/v1` in Docker).
 *
 * On the server, prefer IPv4 for localhost: the API's local default bind address is 127.0.0.1,
 * and Node may resolve localhost to ::1 first on Windows.
 */
const configuredApiBaseUrl =
  process.env.API_INTERNAL_BASE_URL || publicEnv.NEXT_PUBLIC_API_BASE_URL;
const parsedApiBaseUrl = new URL(configuredApiBaseUrl);
if (parsedApiBaseUrl.hostname === 'localhost') parsedApiBaseUrl.hostname = '127.0.0.1';

export const apiBaseUrl = parsedApiBaseUrl.toString().replace(/\/+$/, '');

export const isProduction = process.env.NODE_ENV === 'production';
