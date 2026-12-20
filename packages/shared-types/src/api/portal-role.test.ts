import { describe, expect, it } from 'vitest';
import { ORGANIZATION_ROLES, roleUsesPortal } from './organizations.js';

describe('roleUsesPortal', () => {
  it('keeps the driver in the app and everyone who manages something in the portal', () => {
    expect(roleUsesPortal('driver')).toBe(false);
    for (const role of ORGANIZATION_ROLES.filter((r) => r !== 'driver')) {
      expect(roleUsesPortal(role)).toBe(true);
    }
  });
});
