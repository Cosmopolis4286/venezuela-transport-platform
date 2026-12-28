// Pure helpers of the local menu (menu.mjs): no I/O, so `node --test` can check them.

/** The ports the local stack uses: one table instead of numbers scattered through the menu. */
export const PORTS = {
  web: 3000,
  api: 4000,
  passenger: 8081,
  transport: 8082,
};

/** Node the project needs: 24.15 or newer, below 25 (see package.json "engines"). */
export function nodeFits(version) {
  const [major, minor] = String(version).replace(/^v/, '').split('.').map(Number);
  return major === 24 && minor >= 15;
}

/** Orders `node-v24.<minor>.<patch>-…` folder names newest first (numerically, not as text). */
export function newestNodeFirst(names) {
  const parts = (name) => (name.split('-')[1] ?? '').replace(/^v/, '').split('.').map(Number);
  return [...names].sort((a, b) => {
    const [x, y] = [parts(a), parts(b)];
    for (let i = 0; i < 3; i++) if ((y[i] ?? 0) !== (x[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    return 0;
  });
}

/** True for a syntactically valid RFC 1918 IPv4 address. */
export function isPrivateIPv4(address) {
  const octets = String(address).split('.').map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return false;
  }
  const [first, second] = octets;
  return (
    first === 10 ||
    (first === 192 && second === 168) ||
    (first === 172 && second >= 16 && second <= 31)
  );
}

/** Single-quoted for `sh`: a quote inside the text cannot end the quoting. */
export const shQuote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

/** What may travel to another window as an argument: words, e-mails, file names (no shell syntax). */
export const SAFE_ARGS = /^[\w.@+:-]+( [\w.@+:-]+)*$/;

/** "s", "si" or "sí" (any case) is yes; anything else, including an empty answer, is no. */
export const isYes = (answer) => /^s[ií]?$/i.test(String(answer).trim());

/** The option keys closest to a mistyped one (shared prefix or a one-letter slip), at most 3. */
export function closeKeys(keys, name) {
  const wanted = name.toLowerCase();
  const close = (a, b) => {
    if (a.startsWith(b) || b.startsWith(a) || a.includes(b)) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let diff = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) diff++;
    return diff <= 1;
  };
  return keys.filter((key) => close(key, wanted)).slice(0, 3);
}

/** Last `max` characters of a stream of text (errors of a child process stay bounded). */
export const tail = (text, max) => (text.length > max ? text.slice(-max) : text);

/**
 * Backups to delete so that only the newest `keep` of each kind stay. A kind is the name before
 * the date: `vtp-<date>.dump` (manual) and `antes-de-borrar-<date>.dump` rotate separately, so a
 * burst of safety copies never pushes out the manual ones. Names that do not follow the pattern
 * are never touched.
 */
export function backupsToDelete(names, keep) {
  const groups = new Map();
  for (const name of names) {
    const match = /^(.+)-(\d{8}-\d{6})\.dump$/.exec(name);
    if (!match) continue;
    groups.set(match[1], [...(groups.get(match[1]) ?? []), name]);
  }
  const limit = Math.max(1, Math.floor(keep) || 1);
  // The date is sortable text: newest first.
  return [...groups.values()].flatMap((group) => group.sort().reverse().slice(limit));
}

/**
 * True when nothing known stops a phone on the same network from reaching Metro and the API: no
 * missing firewall rule, no blocking rule and no «Public» network. `null` (not Windows, or
 * PowerShell unusable) is not guessed at: it counts as reachable.
 */
export const phoneReachable = (state) =>
  !state || (!state.missing.length && !state.blocking.length && !state.publicNetwork);

/** An Expo tunnel that dies sooner than this after starting never worked (login, ngrok, network). */
export const TUNNEL_STARTUP_MS = 90_000;

/** Whether Metro's exit counts as «the tunnel did not start»: it failed, on its own, too early. */
export const tunnelFailedToStart = ({ code, signal, elapsedMs }) =>
  code !== 0 && (!signal || signal === 'SIGTERM') && elapsedMs < TUNNEL_STARTUP_MS;
