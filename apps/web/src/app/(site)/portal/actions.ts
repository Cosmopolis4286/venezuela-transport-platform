'use server';

import {
  formatAccessCode,
  LEGAL_VERSION,
  type CreatedAccessCode,
  type OrganizationMembershipSummary,
} from '@vtp/shared-types';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/lib/form-state';
import { ApiError, apiRequest } from '@/lib/server/api';
import { endSession } from '@/lib/server/session';

// Every action calls the API with the caller's session; the API authorizes each request.

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const optional = (form: FormData, name: string) => text(form, name) || undefined;

function failure(error: unknown): FormState {
  if (error instanceof ApiError) {
    if (error.status === 401) redirect('/login?expired=1');
    return {
      error: error.userMessage,
      fieldErrors: Object.fromEntries(error.details.map((d) => [d.field, d.message])),
    };
  }
  return { error: 'No pudimos conectar con el servidor. Inténtalo de nuevo.' };
}

export async function logout(): Promise<void> {
  await endSession();
  redirect('/login');
}

export async function createOrganization(_: FormState, form: FormData): Promise<FormState> {
  let created: OrganizationMembershipSummary;
  try {
    created = await apiRequest<OrganizationMembershipSummary>('/organizations', {
      method: 'POST',
      body: {
        type: text(form, 'type'),
        legalName: text(form, 'legalName'),
        tradeName: optional(form, 'tradeName'),
        rif: text(form, 'rif'),
        phone: optional(form, 'phone'),
        email: optional(form, 'email'),
        state: optional(form, 'state'),
        city: optional(form, 'city'),
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.reason === 'RIF_TAKEN') {
      const message =
        'Ya hay una organización registrada con ese RIF. Si es tu empresa, pide a su dueño que te invite; si crees que es un error, escríbenos desde Ayuda.';
      return { error: message, fieldErrors: { rif: message } };
    }
    return failure(error);
  }
  redirect(`/portal/organizations/${created.organization.id}/start`);
}

export async function respondToInvitation(_: FormState, form: FormData): Promise<FormState> {
  const decision = text(form, 'decision') === 'accept' ? 'accept' : 'decline';
  try {
    await apiRequest(
      `/me/invitations/${encodeURIComponent(text(form, 'invitationId'))}/${decision}`,
      { method: 'POST' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {
    success: decision === 'accept' ? 'Te uniste a la organización.' : 'Invitación rechazada.',
  };
}

export async function inviteMember(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/invitations`,
      {
        method: 'POST',
        body: {
          contactKind: text(form, 'contactKind'),
          destination: text(form, 'destination'),
          role: text(form, 'role'),
        },
      },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Invitación creada. La persona la verá al iniciar sesión con ese contacto.' };
}

export async function revokeInvitation(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/invitations/${encodeURIComponent(text(form, 'invitationId'))}`,
      { method: 'DELETE' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Invitación revocada.' };
}

/** A one-use code for a driver without e-mail; shown once, in the answer (ADR-061). */
export async function createAccessCode(_: FormState, form: FormData): Promise<FormState> {
  let created: CreatedAccessCode;
  try {
    created = await apiRequest<CreatedAccessCode>(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/access-codes`,
      {
        method: 'POST',
        body: {
          firstName: text(form, 'firstName'),
          lastName: text(form, 'lastName'),
          userId: optional(form, 'userId'),
        },
      },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return {
    success: `Código: ${formatAccessCode(created.code)}. Dáselo al conductor ahora: no se vuelve a mostrar. Sirve una vez y vence en 7 días.`,
  };
}

export async function revokeAccessCode(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/access-codes/${encodeURIComponent(text(form, 'codeId'))}`,
      { method: 'DELETE' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Código anulado.' };
}

export async function changeMemberRole(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/members/${encodeURIComponent(text(form, 'userId'))}`,
      { method: 'PATCH', body: { role: text(form, 'role') } },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Rol actualizado.' };
}

export async function removeMember(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/members/${encodeURIComponent(text(form, 'userId'))}`,
      { method: 'DELETE' },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Miembro eliminado.' };
}

/** A selfie of one of the organization's drivers ("Vecino verificado", ADR-053). */
export async function reviewDriverPhoto(_: FormState, form: FormData): Promise<FormState> {
  const decision = text(form, 'decision');
  try {
    await apiRequest(
      `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/driver-photos/${encodeURIComponent(text(form, 'photoId'))}/review`,
      { method: 'POST', body: { decision, reason: optional(form, 'reason') } },
    );
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: decision === 'approve' ? 'Foto aprobada.' : 'Foto rechazada.' };
}

/** Accepts the current Terms and Privacy Policy (after a new version is published). */
export async function acceptTerms(): Promise<void> {
  await apiRequest('/me/terms', { method: 'POST', body: { version: LEGAL_VERSION } });
  refresh();
}

/** Deletes the account (the API refuses while something is pending) and signs out. */
export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  if (
    String(form.get('confirm') ?? '')
      .trim()
      .toUpperCase() !== 'BORRAR'
  ) {
    return { error: 'Escribe BORRAR para confirmar.' };
  }
  try {
    await apiRequest('/me', { method: 'DELETE' });
  } catch (error) {
    return failure(error);
  }
  await endSession();
  redirect('/login?deleted=1');
}

/** "Avísame cuando vuelva el servicio" (ADR-131). */
export async function joinWaitlist(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest('/me/waitlist', { method: 'POST', body: { routeId: text(form, 'routeId') } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Listo: te avisamos cuando vuelva el servicio.' };
}

export async function leaveWaitlist(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/me/waitlist/${encodeURIComponent(text(form, 'routeId'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Saliste de la lista.' };
}
