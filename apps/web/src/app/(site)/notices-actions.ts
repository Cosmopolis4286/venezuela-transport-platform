'use server';

import type { InboxResponse, SafetyIncident } from '@vtp/shared-types';
import { apiRequest } from '@/lib/server/api';

// The bell and the notices page of the panels. Every call uses the caller's own session; the API
// only ever returns and changes the caller's notices.

export interface LoadNoticesOptions {
  /** Only the ones not read yet. */
  unread?: boolean;
  /** How many entries at most (the API allows up to 100). */
  limit?: number;
}

/** The latest notices; null when it could not be read (the screen then keeps what it had). */
export async function loadNotices(options: LoadNoticesOptions = {}): Promise<InboxResponse | null> {
  const query = new URLSearchParams({ group: '1' });
  if (options.unread) query.set('unread', '1');
  if (options.limit) query.set('limit', String(Math.min(Math.max(options.limit, 1), 100)));
  try {
    return await apiRequest<InboxResponse>(`/me/notices?${query}`);
  } catch {
    return null;
  }
}

/** These notices (a folded entry stands for several) or all of them as read. */
export async function markNoticesRead(ids?: string[]): Promise<boolean> {
  try {
    await apiRequest('/me/notices/read', { method: 'POST', body: ids ? { ids } : {} });
    return true;
  } catch {
    return false;
  }
}

/**
 * «Tomar la alerta» from the notice of an emergency: finds the open alert of that ride and takes
 * it, as on the Emergencias screen (the API checks the permission). The message is for the person.
 */
export async function takeEmergencyOfRide(
  rideId: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    const incidents = await apiRequest<SafetyIncident[]>('/admin/safety-incidents');
    const open = incidents.find((i) => i.ride.id === rideId && !i.resolvedAt);
    if (!open) return { ok: false, message: 'Esa alerta ya fue atendida.' };
    await apiRequest(`/admin/safety-incidents/${encodeURIComponent(open.id)}/claim`, {
      method: 'POST',
    });
    return { ok: true, message: 'Tomaste la alerta: llama ya a quien la envió.' };
  } catch {
    return { ok: false, message: 'No se pudo tomar la alerta. Ábrela para ver qué pasó.' };
  }
}
