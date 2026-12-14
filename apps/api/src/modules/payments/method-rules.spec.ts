import { describe, expect, it } from 'vitest';
import { blockedMethods, methodRules, type RuleRow } from './method-rules.js';

const rows: RuleRow[] = [
  { organizationId: null, method: 'pix', enabled: false },
  { organizationId: 'org-a', method: 'usdt', enabled: false },
  { organizationId: 'org-b', method: 'bank_transfer', enabled: false },
  { organizationId: 'org-a', method: 'pago_movil', enabled: true },
];

describe('blockedMethods', () => {
  it('blocks what the platform or the organization blocked, and nothing else', () => {
    expect([...blockedMethods(rows, 'org-a')].sort()).toEqual(['pix', 'usdt']);
    expect([...blockedMethods(rows, 'org-b')].sort()).toEqual(['bank_transfer', 'pix']);
    expect([...blockedMethods(rows, null)]).toEqual(['pix']);
  });

  it('allows everything when nothing was set', () => {
    expect(blockedMethods([], 'org-a').size).toBe(0);
  });
});

describe('organization choice (ADR-105)', () => {
  const own: RuleRow[] = [
    { organizationId: 'org-a', method: 'usdt', enabled: false, disabledByOrganization: false },
  ];

  it('blocks what the organization turned off, only for that organization', () => {
    const rows: RuleRow[] = [
      { organizationId: 'org-a', method: 'pix', enabled: true, disabledByOrganization: true },
    ];
    expect([...blockedMethods(rows, 'org-a')]).toEqual(['pix']);
    expect(blockedMethods(rows, 'org-b').size).toBe(0);
    expect(blockedMethods(rows, null).size).toBe(0);
  });

  it('shows the choice apart from the admin hold, and both block', () => {
    const rows = own.concat([
      { organizationId: 'org-a', method: 'pix', enabled: true, disabledByOrganization: true },
    ]);
    const list = methodRules(rows, 'org-a');
    const by = (m: string) => list.find((r) => r.method === m)!;
    expect(by('pix')).toMatchObject({
      organizationDisabled: true,
      organizationEnabled: true,
      allowed: false,
    });
    expect(by('usdt')).toMatchObject({
      organizationDisabled: false,
      organizationEnabled: false,
      allowed: false,
    });
    expect(by('pago_movil')).toMatchObject({ organizationDisabled: false, allowed: true });
  });
});

describe('methodRules', () => {
  it('shows both levels and the result', () => {
    const list = methodRules(rows, 'org-a');
    const by = (m: string) => list.find((r) => r.method === m)!;
    expect(by('pix')).toEqual({
      method: 'pix',
      platformEnabled: false,
      organizationEnabled: null,
      organizationDisabled: false,
      allowed: false,
    });
    expect(by('usdt')).toMatchObject({
      platformEnabled: true,
      organizationEnabled: false,
      allowed: false,
    });
    expect(by('pago_movil')).toMatchObject({ organizationEnabled: true, allowed: true });
    expect(by('bank_transfer')).toMatchObject({ organizationEnabled: null, allowed: true });
  });

  it('platform view has no organization setting', () => {
    expect(methodRules(rows, null).every((r) => r.organizationEnabled === null)).toBe(true);
  });
});
