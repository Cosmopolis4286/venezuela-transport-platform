import { describe, expect, it } from 'vitest';
import type { InboxNotice } from '@vtp/shared-types';
import { noticeDayLabel, noticeStyle, noticeTitle } from './notice-style';

describe('noticeStyle', () => {
  it('makes an emergency urgent and bad news a warning', () => {
    expect(noticeStyle('safety_alert').tone).toBe('urgent');
    expect(noticeStyle('payment_rejected').tone).toBe('warning');
    expect(noticeStyle('payment_confirmed').tone).toBe('plain');
  });
});

describe('noticeDayLabel', () => {
  // 2026-12-28 12:00 in Venezuela (UTC−4).
  const now = Date.parse('2026-12-28T16:00:00Z');
  it('groups by the calendar day in Venezuela', () => {
    expect(noticeDayLabel('2026-12-28T15:59:00Z', now)).toBe('Hoy');
    // 00:30 in Venezuela on the 28th is still today; 23:30 on the 27th is yesterday.
    expect(noticeDayLabel('2026-12-28T04:30:00Z', now)).toBe('Hoy');
    expect(noticeDayLabel('2026-12-28T03:30:00Z', now)).toBe('Ayer');
    expect(noticeDayLabel('2026-12-26T20:00:00Z', now)).toBe('Antes');
  });
});

describe('noticeTitle', () => {
  const alert = (reference: InboxNotice['reference']): InboxNotice => ({
    id: 'n1',
    kind: 'safety_alert',
    reference,
    createdAt: '2026-12-28T12:00:00Z',
    read: false,
    count: 1,
    ids: ['n1'],
  });
  it('says what a security notice is about', () => {
    expect(noticeTitle(alert({ key: 'rideId', id: 'r1' }))).toBe('Emergencia en un viaje');
    expect(noticeTitle(alert({ key: 'screen', id: 'reconciliation' }))).toBe(
      'Las cuentas no cuadran',
    );
    expect(noticeTitle(alert({ key: 'orgPaymentsId', id: 'o1' }))).toBe(
      'Cambió dónde o cómo se cobra',
    );
    expect(noticeTitle(alert(null))).toBe('Aviso de seguridad');
  });
});
