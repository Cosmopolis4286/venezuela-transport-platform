/**
 * Which lines operate at which terminal (ADR-091). A line asks, the terminal accepts, and either
 * can end it. An active link lets the terminal read the line's staff credentials and vehicle
 * stickers (ADR-087, 088, 090); it gives nothing else.
 */
export const TERMINAL_LINK_STATUSES = ['pending', 'active', 'ended'] as const;
export type TerminalLinkStatus = (typeof TERMINAL_LINK_STATUSES)[number];

export const TERMINAL_LINK_STATUS_LABELS: Record<TerminalLinkStatus, string> = {
  pending: 'Pendiente',
  active: 'Activa',
  ended: 'Terminada',
};

export interface TerminalLinkParty {
  id: string;
  name: string;
}

export interface TerminalLink {
  id: string;
  terminal: TerminalLinkParty;
  line: TerminalLinkParty;
  status: TerminalLinkStatus;
  createdAt: string;
  acceptedAt: string | null;
  endedAt: string | null;
}

/** `POST /organizations/:id/terminal-links`, from the line. */
export interface RequestTerminalLinkRequest {
  terminalOrganizationId: string;
}
