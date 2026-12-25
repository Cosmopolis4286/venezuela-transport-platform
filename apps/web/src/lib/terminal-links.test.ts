import type { TerminalLink } from '@vtp/shared-types';
import { describe, expect, it } from 'vitest';
import { countByStatus, linkSummary, sortLinks } from './terminal-links';

const link = (id: string, status: TerminalLink['status'], createdAt: string): TerminalLink =>
  ({ id, status, createdAt }) as TerminalLink;

describe('terminal links', () => {
  const links = [
    link('a', 'active', '2026-12-01'),
    link('b', 'ended', '2026-12-20'),
    link('c', 'pending', '2026-12-10'),
    link('d', 'active', '2026-12-15'),
  ];

  it('puts pending first, then active, newest first', () => {
    expect(sortLinks(links).map((l) => l.id)).toEqual(['c', 'd', 'a', 'b']);
  });

  it('counts by status', () => {
    expect(countByStatus(links)).toEqual({ pending: 1, active: 2, ended: 1 });
  });

  it('words the summary for each side', () => {
    expect(linkSummary(true, { pending: 2, active: 0, ended: 0 })).toBe(
      '2 líneas esperan tu respuesta.',
    );
    expect(linkSummary(false, { pending: 1, active: 0, ended: 0 })).toMatch(
      /espera que el terminal/,
    );
    expect(linkSummary(false, { pending: 0, active: 1, ended: 0 })).toBe('1 vínculo activo.');
    expect(linkSummary(false, { pending: 0, active: 0, ended: 3 })).toBeNull();
  });
});
