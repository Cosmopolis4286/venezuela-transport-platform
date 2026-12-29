import type { UserProfile } from '@vtp/shared-types';
import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api/client';
import { ApiError } from '../api/errors';
import { memoryResponseCache, PROFILE_KEY } from '../api/response-cache';
import { loadSession } from './auth-context';

vi.mock('react-native', () => ({ AppState: { addEventListener: vi.fn() } }));
vi.mock('../push/push-registration', () => ({ unregisterFromPush: vi.fn() }));

const user = { id: 'u1', name: 'Luis' } as unknown as UserProfile;

function fakeApi(answer: () => Promise<unknown>): ApiClient {
  return {
    hasSession: true,
    restore: async () => true,
    request: answer,
  } as unknown as ApiClient;
}

const noSignal = () => Promise.reject(new ApiError(0, 'NETWORK', 'Network request failed'));

describe('loadSession', () => {
  it('signs in with the profile from the API', async () => {
    expect(
      await loadSession(
        fakeApi(async () => user),
        memoryResponseCache(),
      ),
    ).toEqual({
      status: 'signedIn',
      user,
    });
  });

  it('waits for the second step when the saved session has not passed two-step verification', async () => {
    const pending = { ...user, mfaPending: true } as UserProfile;
    expect(
      await loadSession(
        fakeApi(async () => pending),
        null,
      ),
    ).toEqual({
      status: 'mfaPending',
      user: pending,
    });
  });

  it('opens with the saved profile when there is no signal', async () => {
    const cache = memoryResponseCache();
    cache.write(PROFILE_KEY, user);
    expect(await loadSession(fakeApi(noSignal), cache)).toEqual({
      status: 'signedIn',
      user,
      offline: true,
    });
  });

  it('needs signal without a saved profile, or when the API answers with an error', async () => {
    expect((await loadSession(fakeApi(noSignal), memoryResponseCache())).status).toBe(
      'unavailable',
    );
    expect((await loadSession(fakeApi(noSignal), null)).status).toBe('unavailable');
    const cache = memoryResponseCache();
    cache.write(PROFILE_KEY, user);
    const failing = () => Promise.reject(new ApiError(500, 'INTERNAL_ERROR', 'boom'));
    expect((await loadSession(fakeApi(failing), cache)).status).toBe('unavailable');
  });

  it('deletes the saved screens when the session ended by itself', async () => {
    const cache = memoryResponseCache();
    cache.write(PROFILE_KEY, user);
    cache.write('api:/organizations/o1/settlement', { balances: [] });
    const ended = { hasSession: false, restore: async () => false } as unknown as ApiClient;
    expect(await loadSession(ended, cache)).toEqual({ status: 'signedOut', expired: true });
    expect(cache.read(PROFILE_KEY)).toBeNull();
    expect(cache.read('api:/organizations/o1/settlement')).toBeNull();
  });
});
