'use server';

import type { SupportTicketDetail } from '@vtp/shared-types';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API authorizes each call with the caller's session: a request is only ever the caller's own.

const id = (form: FormData) => encodeURIComponent(text(form, 'ticketId'));

export async function createSupportTicket(_: FormState, form: FormData): Promise<FormState> {
  let created: SupportTicketDetail;
  try {
    created = await apiRequest<SupportTicketDetail>('/me/support/tickets', {
      method: 'POST',
      body: {
        category: text(form, 'category'),
        subject: text(form, 'subject'),
        body: text(form, 'body'),
        bookingCode: text(form, 'bookingCode') || undefined,
        organizationId: text(form, 'organizationId') || undefined,
      },
    });
  } catch (error) {
    return failure(error, { VALIDATION_FAILED: 'Escribe un asunto y cuéntanos qué pasó.' });
  }
  redirect(`/portal/help/requests/${created.id}?new=1`);
}

export async function replySupportTicket(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/support/tickets/${id(form)}/messages`, {
      method: 'POST',
      body: { body: text(form, 'body') },
    });
  } catch (error) {
    return failure(error, { VALIDATION_FAILED: 'Escribe tu mensaje.' });
  }
  refresh();
  return { success: 'Enviamos tu mensaje.' };
}

export async function closeSupportTicket(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/support/tickets/${id(form)}/close`, { method: 'POST' });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Marcamos tu solicitud como resuelta.' };
}

export async function rateSupportTicket(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/support/tickets/${id(form)}/rating`, {
      method: 'POST',
      body: { stars: Number(text(form, 'stars')), comment: text(form, 'comment') || undefined },
    });
  } catch (error) {
    return failure(error, { VALIDATION_FAILED: 'Elige de 1 a 5 estrellas.' });
  }
  refresh();
  return { success: 'Gracias por contarnos cómo te fue.' };
}
