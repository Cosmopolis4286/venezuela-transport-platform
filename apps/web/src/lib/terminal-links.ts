import type { TerminalLink } from '@vtp/shared-types';

const ORDER: Record<TerminalLink['status'], number> = { pending: 0, active: 1, ended: 2 };

/** Requests waiting for an answer first, then active links, each newest first. */
export function sortLinks(links: readonly TerminalLink[]): TerminalLink[] {
  return [...links].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || b.createdAt.localeCompare(a.createdAt),
  );
}

export function countByStatus(links: readonly TerminalLink[]) {
  return {
    pending: links.filter((l) => l.status === 'pending').length,
    active: links.filter((l) => l.status === 'active').length,
    ended: links.filter((l) => l.status === 'ended').length,
  };
}

/** The line a terminal's owner has to answer, or what the line is waiting for. */
export function linkSummary(isTerminal: boolean, counts: ReturnType<typeof countByStatus>) {
  if (counts.pending > 0) {
    if (isTerminal) {
      return counts.pending === 1
        ? '1 línea espera tu respuesta.'
        : `${counts.pending} líneas esperan tu respuesta.`;
    }
    return counts.pending === 1
      ? '1 solicitud espera que el terminal la acepte.'
      : `${counts.pending} solicitudes esperan que el terminal las acepte.`;
  }
  if (counts.active > 0) {
    return counts.active === 1 ? '1 vínculo activo.' : `${counts.active} vínculos activos.`;
  }
  return null;
}
