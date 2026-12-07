'use server';

import { refresh } from 'next/cache';
import { MAX_REFUND_TIERS, type RefundTier } from '@vtp/shared-types';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API restricts these routes to platform admins (reviewers get 403).

const decimal = (form: FormData, name: string) => text(form, name).replace(',', '.');

/** Tiers typed in rows `<prefix>Hours:N` / `<prefix>Percent:N`; empty rows are skipped. */
function tiersFrom(form: FormData, prefix = 'tier'): RefundTier[] {
  const tiers: RefundTier[] = [];
  for (let i = 0; i < MAX_REFUND_TIERS; i++) {
    const hours = text(form, `${prefix}Hours:${i}`).replace(',', '.');
    const percent = text(form, `${prefix}Percent:${i}`);
    if (!hours && !percent) continue;
    tiers.push({ hoursBefore: Number(hours), percent: Number(percent) });
  }
  return tiers.sort((a, b) => b.hoursBefore - a.hoursBefore);
}

const POLICY_RULES = {
  VALIDATION_FAILED:
    'Revisa la política: comisión entre 0 y 100 con hasta dos decimales; de 1 a 4 tramos con horas distintas (0 a 720, en cuartos de hora: 0,5 son 30 minutos) y porcentajes enteros de 0 a 100; cancelación de taxis y motos: de 0 a 60 minutos gratis y una tasa entera de 0 a 100 %.',
};

export async function setPlatformPolicy(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/admin/settlement-policy', {
      method: 'PUT',
      body: {
        reason: text(form, 'reason') || undefined,
        commissionRate: decimal(form, 'commissionRate'),
        refundTiers: tiersFrom(form),
        suburbanRefundTiers: tiersFrom(form, 'suburban'),
        rideCancellation: {
          freeMinutes: Number(form.get('freeMinutes')),
          feePercent: Number(form.get('feePercent')),
        },
      },
    });
  } catch (error) {
    return failure(error, POLICY_RULES);
  }
  refresh();
  return { success: 'Política general guardada. Se aplica desde ahora.' };
}

export async function setOrganizationPolicy(_: FormState, form: FormData): Promise<FormState> {
  const commissionRate = decimal(form, 'commissionRate');
  const ownTiers = form.get('ownTiers') === 'on';
  try {
    await apiRequest(
      `/admin/organizations/${encodeURIComponent(text(form, 'organizationId'))}/policy`,
      {
        method: 'PUT',
        body: {
          reason: text(form, 'reason') || undefined,
          commissionRate: commissionRate || null,
          refundTiers: ownTiers ? tiersFrom(form) : null,
          paymentCollection:
            text(form, 'paymentCollection') === 'operator' ? 'operator' : 'platform',
          acceptsTripPacks: form.get('acceptsTripPacks') === 'on',
        },
      },
    );
  } catch (error) {
    return failure(error, POLICY_RULES);
  }
  refresh();
  return { success: 'Política de la empresa guardada.' };
}

export async function createPayout(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/admin/organizations/${encodeURIComponent(text(form, 'organizationId'))}/payouts`,
      {
        method: 'POST',
        body: {
          direction: text(form, 'direction') === 'from_operator' ? 'from_operator' : 'to_operator',
          driverUserId: text(form, 'driverUserId') || undefined,
          currency: text(form, 'currency'),
          amount: decimal(form, 'amount'),
          method: text(form, 'method'),
          reference: text(form, 'reference'),
          note: text(form, 'note') || undefined,
        },
      },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Revisa el pago: un monto mayor que cero con hasta dos decimales y la referencia de la transferencia.',
    });
  }
  refresh();
  return { success: 'Pago registrado.' };
}

export async function voidPayout(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/payouts/${encodeURIComponent(text(form, 'payoutId'))}/void`, {
      method: 'POST',
      body: { reason: text(form, 'reason') },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Explica en unas palabras por qué se anula el pago.',
    });
  }
  refresh();
  return { success: 'Pago anulado.' };
}

export async function markRefunded(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/refunds/${encodeURIComponent(text(form, 'paymentId'))}`, {
      method: 'POST',
      body: { reference: text(form, 'reference') },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Escribe la referencia de la transferencia con la que devolviste el dinero.',
    });
  }
  refresh();
  return { success: 'Reembolso registrado.' };
}

/** The independent drivers' commission (ADR-045): a raise starts 30 days later. */
export async function setIndependentCommission(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/admin/independent-commission', {
      method: 'PUT',
      body: { rate: decimal(form, 'rate'), reason: text(form, 'reason') || undefined },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Escribe un porcentaje entre 0 y 100, con hasta dos decimales.',
    });
  }
  refresh();
  return {
    success:
      'Comisión guardada. Si sube, rige en 30 días y ya avisamos a los conductores; si baja, desde ahora.',
  };
}

/** Creates this week's automatic payouts now (they also run on Monday mornings). */
export async function runDriverPayouts(_: FormState): Promise<FormState> {
  try {
    const result = await apiRequest<{ week: string; created: number; sent: number }>(
      '/admin/driver-payouts/run',
      { method: 'POST' },
    );
    refresh();
    return {
      success: `Semana ${result.week}: ${result.created} pagos nuevos${result.sent ? `, ${result.sent} enviados` : ''}.`,
    };
  } catch (error) {
    return failure(error);
  }
}

/** Finance transferred an automatic payout: its reference marks it as sent. */
export async function markPayoutSent(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/payouts/${encodeURIComponent(text(form, 'payoutId'))}/sent`, {
      method: 'POST',
      body: { reference: text(form, 'reference') },
    });
  } catch (error) {
    return failure(error, { VALIDATION_FAILED: 'Escribe la referencia de la transferencia.' });
  }
  refresh();
  return { success: 'Pago marcado como enviado; avisamos al conductor.' };
}

/** A driver reported paying their commission debt (ADR-046): the money arrived, or it did not. */
export async function reviewDebtReport(_: FormState, form: FormData): Promise<FormState> {
  const decision = text(form, 'decision');
  const id = encodeURIComponent(text(form, 'reportId'));
  try {
    await apiRequest(
      `/admin/driver-debt-reports/${id}/${decision === 'confirm' ? 'confirm' : 'reject'}`,
      {
        method: 'POST',
        ...(decision === 'confirm' ? {} : { body: { reason: text(form, 'reason') } }),
      },
    );
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Para rechazarlo, escribe el motivo (lo verá el conductor).',
    });
  }
  refresh();
  return {
    success:
      decision === 'confirm'
        ? 'Pago confirmado y registrado.'
        : 'Pago rechazado; avisamos al conductor.',
  };
}
