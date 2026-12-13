'use server';

import { refresh } from 'next/cache';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

// The API checks `organization.manage`; conflicts come back with a reason that `failure` turns
// into Spanish.

const linksPath = (form: FormData) =>
  `/organizations/${encodeURIComponent(text(form, 'organizationId'))}/terminal-links`;

/** The line asks a terminal to link (ADR-091). */
export async function requestTerminalLink(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(linksPath(form), {
      method: 'POST',
      body: { terminalOrganizationId: text(form, 'terminalOrganizationId') },
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Solicitud enviada: el terminal debe aceptarla.' };
}

export async function acceptTerminalLink(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${linksPath(form)}/${encodeURIComponent(text(form, 'linkId'))}/accept`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Vínculo aceptado.' };
}

export async function endTerminalLink(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`${linksPath(form)}/${encodeURIComponent(text(form, 'linkId'))}/end`, {
      method: 'POST',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Vínculo terminado: la lectura de QR quedó cerrada.' };
}
