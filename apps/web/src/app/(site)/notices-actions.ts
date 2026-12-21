'use server';

import type { InboxResponse } from '@vtp/shared-types';
import { apiRequest } from '@/lib/server/api';

// The bell of the panels. Every call uses the caller's own session; the API only ever returns and
// changes the caller's notices.

/** The latest notices; null when it could not be read (the bell then keeps what it had). */
export async function loadNotices(): Promise<InboxResponse | null> {
  try {
    return await apiRequest<InboxResponse>('/me/notices');
  } catch {
    return null;
  }
}

/** One notice (`id`) or all of them as read. */
export async function markNoticesRead(id?: string): Promise<boolean> {
  try {
    await apiRequest(id ? `/me/notices/${encodeURIComponent(id)}/read` : '/me/notices/read', {
      method: 'POST',
    });
    return true;
  } catch {
    return false;
  }
}
