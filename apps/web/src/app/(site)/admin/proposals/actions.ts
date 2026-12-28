'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { Proposal, ProposalInput } from '@vtp/shared-types';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API restricts these routes to platform administrators (ADR-331).

const RULES = {
  VALIDATION_FAILED:
    'Revisa los datos: el nombre interno y el de la empresa son obligatorios, las comisiones van de 0 a 100, los días de duración de 7 a 365 y el aviso previo de 1 a 90 días.',
};

function inputOf(form: FormData): ProposalInput {
  const frequency = text(form, 'settlementFrequency');
  return {
    title: text(form, 'title'),
    vtpName: text(form, 'vtpName'),
    vtpRif: text(form, 'vtpRif'),
    vtpAddress: text(form, 'vtpAddress'),
    companyName: text(form, 'companyName'),
    companyRif: text(form, 'companyRif'),
    companyAddress: text(form, 'companyAddress'),
    representativeName: text(form, 'representativeName'),
    representativeId: text(form, 'representativeId'),
    routes: String(form.get('routes') ?? '').trim(),
    startDate: text(form, 'startDate') || null,
    durationDays: Number(text(form, 'durationDays')),
    pilotCommissionPercent: text(form, 'pilotCommissionPercent'),
    afterCommissionPercent: text(form, 'afterCommissionPercent'),
    settlementFrequency: frequency === 'biweekly' ? 'biweekly' : 'weekly',
    supportChannel: text(form, 'supportChannel'),
    supportHours: text(form, 'supportHours'),
    noticeDays: Number(text(form, 'noticeDays')),
    refundPolicy: text(form, 'refundPolicy'),
    mayNameCompany: form.get('mayNameCompany') === 'on',
    jurisdiction: text(form, 'jurisdiction'),
    city: text(form, 'city'),
  };
}

/** Creates the proposal and opens it to print. */
export async function createProposal(_: FormState, form: FormData): Promise<FormState> {
  let id: string;
  try {
    const created = await apiRequest<Proposal>('/admin/proposals', {
      method: 'POST',
      body: inputOf(form),
    });
    id = created.id;
  } catch (error) {
    return failure(error, RULES);
  }
  redirect(`/admin/proposals/${id}`);
}

export async function updateProposal(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/proposals/${encodeURIComponent(text(form, 'id'))}`, {
      method: 'PUT',
      body: inputOf(form),
    });
  } catch (error) {
    return failure(error, RULES);
  }
  refresh();
  return { success: 'Propuesta guardada.' };
}

export async function deleteProposal(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/proposals/${encodeURIComponent(text(form, 'id'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  redirect('/admin/proposals');
}
