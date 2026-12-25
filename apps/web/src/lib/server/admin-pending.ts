import 'server-only';
import { connection } from 'next/server';
import { cache } from 'react';
import {
  ADMIN_QUEUE_KEYS,
  type AdminOverview,
  type AdminQueue,
  type AdminQueueKey,
  type UserProfile,
} from '@vtp/shared-types';
import { apiFetch } from './api';

export type Staff = Pick<UserProfile, 'platformRole' | 'platformPermissions'>;

/**
 * The staff overview (`GET /admin/overview`): queues and the day's figures in one read, however
 * many parts of the page ask (`cache`, keyed by the user object of the request). The API caches it
 * per role for a few seconds. A failure gives null: a badge never breaks the page.
 */
export const adminOverview = cache(async (user: Staff): Promise<AdminOverview | null> => {
  void user;
  // Request-time data: said before the try, so a prerender is not mistaken for a failed read.
  await connection();
  try {
    return await apiFetch<AdminOverview>('/admin/overview');
  } catch {
    return null;
  }
});

/** Size of each queue this role sees; a queue it cannot see counts zero. */
export async function pendingCounts(user: Staff): Promise<Record<AdminQueueKey, number>> {
  const overview = await adminOverview(user);
  const counts = Object.fromEntries(ADMIN_QUEUE_KEYS.map((key) => [key, 0])) as Record<
    AdminQueueKey,
    number
  >;
  for (const queue of overview?.queues ?? []) counts[queue.key] = queue.count;
  return counts;
}

export type { AdminQueue };
