import type { PaymentMethod, PaymentMethodRule } from '@vtp/shared-types';
import { PAYMENT_METHODS } from '@vtp/shared-types';

export interface RuleRow {
  /** Null: the platform's rule. */
  organizationId: string | null;
  method: PaymentMethod;
  enabled: boolean;
  /** The organization turned the method off itself (organization rows only). */
  disabledByOrganization?: boolean;
}

/** The methods blocked by the platform or by `organizationId` (nothing set means allowed). */
export function blockedMethods(rows: RuleRow[], organizationId: string | null): Set<PaymentMethod> {
  return new Set(
    rows
      .filter(
        (r) =>
          (r.organizationId === null || r.organizationId === organizationId) &&
          (!r.enabled || (r.organizationId !== null && r.disabledByOrganization === true)),
      )
      .map((r) => r.method),
  );
}

/** Every method with what the platform and the organization say, for the admin screens. */
export function methodRules(rows: RuleRow[], organizationId: string | null): PaymentMethodRule[] {
  return PAYMENT_METHODS.map((method) => {
    const platform = rows.find((r) => r.organizationId === null && r.method === method);
    const own = organizationId
      ? rows.find((r) => r.organizationId === organizationId && r.method === method)
      : undefined;
    const platformEnabled = platform?.enabled ?? true;
    const organizationEnabled = own ? own.enabled : null;
    const organizationDisabled = own?.disabledByOrganization === true;
    return {
      method,
      platformEnabled,
      organizationEnabled,
      organizationDisabled,
      allowed: platformEnabled && organizationEnabled !== false && !organizationDisabled,
    };
  });
}
