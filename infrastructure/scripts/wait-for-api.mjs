import { apiHealthUrl, waitForApi } from './wait-for-api-lib.mjs';

const baseUrl =
  process.env.API_INTERNAL_BASE_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  'http://127.0.0.1:4000/api/v1';
const timeoutValue = Number(process.env.VTP_API_STARTUP_TIMEOUT_MS ?? 90_000);
const timeoutMs =
  Number.isSafeInteger(timeoutValue) && timeoutValue >= 1_000 ? timeoutValue : 90_000;
const url = apiHealthUrl(baseUrl);

console.log(`Esperando a que la API esté disponible: ${url}`);
try {
  await waitForApi({
    url,
    timeoutMs,
    onAttempt: (reason) => {
      process.stdout.write(`  API todavía no disponible (${reason}). Reintentando…\r`);
    },
  });
  console.log('\nAPI lista. Iniciando Next.js…');
} catch (error) {
  console.error(`\nNo se pudo iniciar la web: ${error.message}`);
  console.error('Inicia la API (pnpm dev:api) y PostgreSQL (pnpm infra:up), o revisa sus logs.');
  process.exitCode = 1;
}
