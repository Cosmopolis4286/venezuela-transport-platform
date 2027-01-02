/** Build the API health URL from the same base URL used by the web server. */
export function apiHealthUrl(baseUrl = 'http://127.0.0.1:4000/api/v1') {
  const parsed = new URL(baseUrl);
  // The local API binds to IPv4 by default; avoid localhost -> ::1 resolution on Windows.
  if (parsed.hostname === 'localhost') parsed.hostname = '127.0.0.1';
  return `${parsed.toString().replace(/\/+$/, '')}/health`;
}

/**
 * Wait until the API health endpoint responds successfully.
 * fetchImpl and sleepImpl are injectable so startup behavior can be tested without a server.
 */
export async function waitForApi({
  url,
  timeoutMs = 90_000,
  intervalMs = 1_000,
  fetchImpl = fetch,
  sleepImpl = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
  onAttempt = () => {},
}) {
  const deadline = now() + timeoutMs;
  let lastFailure = 'sin respuesta';

  while (now() < deadline) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return;
      lastFailure = `HTTP ${response.status}`;
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : String(error);
    }

    onAttempt(lastFailure);
    const remaining = deadline - now();
    if (remaining > 0) await sleepImpl(Math.min(intervalMs, remaining));
  }

  throw new Error(
    `La API no respondió correctamente en ${url} dentro de ${timeoutMs} ms (último error: ${lastFailure}).`,
  );
}
