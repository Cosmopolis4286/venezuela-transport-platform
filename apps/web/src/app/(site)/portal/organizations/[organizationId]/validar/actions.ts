'use server';

import {
  ticketErrorMessage,
  type TicketValidation,
  type ValidateTicketRequest,
} from '@vtp/shared-types';
import { ApiError, apiRequest } from '@/lib/server/api';

export type ValidateOutcome =
  { ok: true; validation: TicketValidation } | { ok: false; message: string };

/**
 * Checks a ticket at boarding and marks the passenger as boarded when it is valid. The API checks
 * that the account may validate tickets of this organization (`tickets.validate`) and that the
 * ticket is this organization's; nothing is decided here.
 */
export async function validateTicket(
  organizationId: string,
  request: ValidateTicketRequest,
): Promise<ValidateOutcome> {
  try {
    const validation = await apiRequest<TicketValidation>(
      `/organizations/${encodeURIComponent(organizationId)}/tickets/validate`,
      { method: 'POST', body: request },
    );
    return { ok: true, validation };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, message: ticketErrorMessage(error.status, error.userMessage) };
    }
    return { ok: false, message: 'No se pudo validar el boleto. Revisa la conexión y reintenta.' };
  }
}
