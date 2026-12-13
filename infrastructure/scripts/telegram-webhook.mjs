// Tells Telegram where to send the bot's messages (ADR-086), or shows / removes that setting.
// Reads TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET from apps/api/.env (or the environment),
// so the token never goes on the command line or in the shell history.
//
// Usage: node infrastructure/scripts/telegram-webhook.mjs set https://TU-DOMINIO
//        node infrastructure/scripts/telegram-webhook.mjs info
//        node infrastructure/scripts/telegram-webhook.mjs delete
//        node infrastructure/scripts/telegram-webhook.mjs me      (checks the token and shows the bot)
// "set" accepts the site (https://example.com) or the full webhook address.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WEBHOOK_PATH = '/api/v1/telegram/webhook';

function dotenv(file) {
  if (!existsSync(file)) return {};
  const values = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && !line.trim().startsWith('#')) {
      values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return values;
}

const env = { ...dotenv(join(ROOT, 'apps/api/.env')), ...process.env };
const token = env.TELEGRAM_BOT_TOKEN;
const secret = env.TELEGRAM_WEBHOOK_SECRET;
const [command = 'info', target] = process.argv.slice(2);

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

/** The webhook address from the site or the full URL; Telegram only accepts HTTPS. */
export function webhookUrl(input) {
  if (!input) throw new Error('Escribe la dirección de tu sitio: https://tu-dominio.com');
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error(`"${input}" no es una dirección válida (usa https://tu-dominio.com).`);
  }
  if (url.protocol !== 'https:') throw new Error('Telegram exige HTTPS.');
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${path.endsWith(WEBHOOK_PATH) ? path : path + WEBHOOK_PATH}`;
}

async function telegram(method, body) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(15_000),
  }).catch((error) => fail(`No pude hablar con Telegram: ${error.message}`));
  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json.ok) fail(`Telegram respondió: ${json.description ?? response.status}`);
  return json.result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!token) fail('Falta TELEGRAM_BOT_TOKEN en apps/api/.env (el token de @BotFather).');
  if (command === 'me') {
    const me = await telegram('getMe');
    console.log(`✔ Token válido: @${me.username} (${me.first_name})`);
    if (env.TELEGRAM_BOT_USERNAME && env.TELEGRAM_BOT_USERNAME !== me.username) {
      console.log(
        `! TELEGRAM_BOT_USERNAME dice "${env.TELEGRAM_BOT_USERNAME}", pero el bot es "${me.username}".`,
      );
    }
  } else if (command === 'set') {
    if (!secret)
      fail('Falta TELEGRAM_WEBHOOK_SECRET en apps/api/.env (16 a 256 letras, números, _ o -).');
    if (!/^[A-Za-z0-9_-]{16,256}$/.test(secret))
      fail('TELEGRAM_WEBHOOK_SECRET debe tener 16 a 256 caracteres: letras, números, _ o -.');
    let url;
    try {
      url = webhookUrl(target);
    } catch (error) {
      fail(error.message);
    }
    await telegram('setWebhook', {
      url,
      secret_token: secret,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false,
    });
    console.log(`✔ Telegram enviará los mensajes a ${url}`);
    console.log('  Pruébalo: en la app toca "Conectar Telegram" y escribe /menu en el bot.');
  } else if (command === 'info') {
    const info = await telegram('getWebhookInfo');
    console.log(info.url ? `Webhook: ${info.url}` : 'Webhook: (ninguno)');
    console.log(`Mensajes pendientes: ${info.pending_update_count}`);
    if (info.last_error_message) {
      const when = info.last_error_date
        ? new Date(info.last_error_date * 1000).toLocaleString()
        : '';
      console.log(`✖ Último error (${when}): ${info.last_error_message}`);
    } else if (info.url) {
      console.log('✔ Sin errores recientes.');
    }
  } else if (command === 'delete') {
    await telegram('deleteWebhook', { drop_pending_updates: false });
    console.log('✔ Webhook quitado: el bot dejó de recibir mensajes.');
  } else {
    fail(`Comando desconocido "${command}". Usa: set <https://dominio>, info, me o delete.`);
  }
}
