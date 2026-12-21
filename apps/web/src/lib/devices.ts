import type { AuthClient } from '@vtp/shared-types';

const CLIENT_NAMES: Record<AuthClient, string> = {
  web: 'Navegador',
  passenger: 'App VTP',
  transport: 'App VTP Transportistas',
};

/** A readable name for a signed-in device from its raw User-Agent (best effort, never exact). */
export function describeDevice(userAgent: string | null, client: AuthClient): string {
  const ua = userAgent ?? '';
  const system = /iPhone|iPad/i.test(ua)
    ? 'iPhone / iPad'
    : /Android/i.test(ua)
      ? 'Android'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/i.test(ua)
          ? 'Mac'
          : /Linux/i.test(ua)
            ? 'Linux'
            : null;
  if (client !== 'web')
    return system ? `${CLIENT_NAMES[client]} · ${system}` : CLIENT_NAMES[client];
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\/|CriOS/.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : null;
  if (browser && system) return `${browser} en ${system}`;
  return browser ?? system ?? CLIENT_NAMES.web;
}

/** "hace 5 min", "hace 3 h", "ayer", "hace 4 días": when a session was last used. */
export function lastSeenText(iso: string, now: number = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 2) return 'ahora mismo';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'ayer' : `hace ${days} días`;
}
