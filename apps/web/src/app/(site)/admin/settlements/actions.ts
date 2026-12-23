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
  return {
    success:
      'Pediste anular el pago. Sigue contando hasta que otra persona de finanzas lo apruebe.',
  };
}

export async function approvePayout(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/payouts/${encodeURIComponent(text(form, 'payoutId'))}/approve`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Pago aprobado.' };
}

export async function approveVoid(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/payouts/${encodeURIComponent(text(form, 'payoutId'))}/void/approve`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Anulación aprobada.' };
}

export async function cancelVoid(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/payouts/${encodeURIComponent(text(form, 'payoutId'))}/void/cancel`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Retiraste la solicitud de anulación.' };
}

/** From which amount a payout needs a second finance person, and how many (ADR-211). */
export async function setPayoutApproval(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/admin/payout-approval', {
      method: 'PUT',
      body: {
        thresholdUsd: decimal(form, 'thresholdUsd'),
        thresholdVes: decimal(form, 'thresholdVes'),
        approvalsRequired: Number(form.get('approvalsRequired')),
      },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED:
        'Revisa los montos (mayores que cero, con hasta dos decimales) y de 1 a 3 aprobadores.',
    });
  }
  refresh();
  return { success: 'Reglas de aprobación guardadas.' };
}

/** What each empty seat a passenger pays for costs, as a % of the fare (ADR-220). */
export async function setEmptySeats(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/admin/empty-seats', {
      method: 'PUT',
      body: { percent: Number(form.get('percent')) },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'El porcentaje debe ser un número entero de 50 a 100.',
    });
  }
  refresh();
  return { success: 'Precio de los puestos vacíos guardado.' };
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

const SCHEDULE_RULES = {
  VALIDATION_FAILED:
    'Revisa el cambio: la fecha debe ser al menos 5 minutos en el futuro y dentro de un año; comisión entre 0 y 100 con hasta dos decimales; de 1 a 4 tramos con horas distintas y porcentajes enteros de 0 a 100.',
  SCHEDULED_SETTING_CLOSED: 'Ese cambio ya se aplicó o se canceló.',
};

/**
 * Schedules the commission and/or the refund tiers filled in the form to start at `effectiveFrom`
 * (Venezuelan time, ADR-068). With `organizationId` they are that operator's own; without, the
 * platform's.
 */
export async function scheduleSettings(_: FormState, form: FormData): Promise<FormState> {
  const organizationId = text(form, 'organizationId') || undefined;
  const local = text(form, 'effectiveFrom');
  if (!local) return { error: 'Elige la fecha y la hora en que empieza a regir.' };
  // The field is Venezuelan time (UTC−4, no daylight saving).
  const effectiveFrom = `${local.length === 16 ? `${local}:00` : local}-04:00`;
  const reason = text(form, 'reason') || undefined;
  const changes: { key: string; value: unknown }[] = [];
  const commission = decimal(form, 'commissionRate');
  if (commission) changes.push({ key: 'commission_rate', value: commission });
  if (form.get('scheduleTiers') === 'on') {
    changes.push({ key: 'refund_tiers', value: tiersFrom(form) });
  }
  if (!organizationId && form.get('scheduleSuburban') === 'on') {
    changes.push({ key: 'suburban_refund_tiers', value: tiersFrom(form, 'suburban') });
  }
  if (!changes.length) {
    return { error: 'Escribe una comisión o marca los tramos que quieres programar.' };
  }
  try {
    for (const change of changes) {
      await apiRequest('/admin/scheduled-settings', {
        method: 'POST',
        body: { organizationId, ...change, effectiveFrom, reason },
      });
    }
  } catch (error) {
    return failure(error, SCHEDULE_RULES);
  }
  refresh();
  return { success: 'Cambio programado. Rige solo, a la fecha indicada; puedes cancelarlo antes.' };
}

export async function cancelScheduledSetting(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/scheduled-settings/${encodeURIComponent(text(form, 'id'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error, SCHEDULE_RULES);
  }
  refresh();
  return { success: 'Cambio cancelado.' };
}

/** An organization asked to collect with its own accounts (ADR-192). */
export async function decideCollectionRequest(_: FormState, form: FormData): Promise<FormState> {
  const approve = text(form, 'decision') === 'approve';
  const id = encodeURIComponent(text(form, 'requestId'));
  try {
    await apiRequest(`/admin/collection-requests/${id}/${approve ? 'approve' : 'reject'}`, {
      method: 'POST',
      body: { note: text(form, 'note') || undefined },
    });
  } catch (error) {
    return failure(error, {
      VALIDATION_FAILED: 'Para rechazarla, escribe el motivo (lo verá la empresa).',
    });
  }
  refresh();
  return {
    success: approve
      ? 'Aprobada: la empresa ya cobra con sus cuentas.'
      : 'Rechazada; la empresa verá tu motivo.',
  };
}
