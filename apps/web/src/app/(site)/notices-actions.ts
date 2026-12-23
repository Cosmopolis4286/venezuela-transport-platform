'use server';

import type { InboxResponse } from '@vtp/shared-types';
import { apiRequest } from '@/lib/server/api';

// The bell of the panels. Every call uses the caller's own session; the API only ever returns and
// changes the caller's notices.

/** The latest notices; null when it could not be read (the bell then keeps what it had). */
export async function loadNotices(): Promise<InboxResponse | null> {
  try {
    return await apiRequest<InboxResponse>('/me/notices?group=1');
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
