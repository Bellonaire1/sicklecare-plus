import { beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';

import { getDB } from '@/lib/offline/db';
import {
  savePendingHealthLog,
  getPendingHealthLogs,
  setActiveUserId,
} from '@/lib/offline/healthLogs';
import { claimPendingSync, syncPendingLogs } from '@/lib/offline/sync';

const ENDPOINTS = {
  AUTH_ME: '/api/auth/me',
  CRISIS_LOG: '/api/crisis-logs',
  SYMPTOM_LOG: '/api/symptom-logs',
  HYDRATION_LOG: '/api/hydration-logs',
};

function setOnline(onLine: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => onLine });
}

function okResponse(data: Record<string, unknown> = { id: 'server-1' }, status = 200) {
  return { ok: true, status, json: async () => data };
}

function authResponse(userId: string) {
  return okResponse({ id: userId, role: 'WARRIOR' }, 200);
}

beforeEach(async () => {
  vi.unstubAllGlobals();
  localStorage.clear();
  setOnline(true);
  const db = await getDB();
  if (db) await db.clear('syncQueue');
});

describe('syncPendingLogs with Ownership & Session Security', () => {
  it('reports offline and leaves the queue untouched when there is no connectivity', async () => {
    setActiveUserId('warrior-1');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 8, bodyLocation: 'Chest' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    setOnline(false);

    const result = await syncPendingLogs();

    expect(result).toEqual({ synced: 0, failed: 0, offline: true, unauthorized: false, skippedUnowned: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await getPendingHealthLogs()).toHaveLength(1);
  });

  it('fails closed and submits zero records when session is missing or expired (HTTP 401)', async () => {
    setActiveUserId('warrior-1');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 7, bodyLocation: 'Back' }, 'warrior-1');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === ENDPOINTS.AUTH_ME) {
        return Promise.resolve({ ok: false, status: 401, json: async () => ({ message: 'Unauthorized' }) });
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.unauthorized).toBe(true);
    expect(result.synced).toBe(0);
    // Only /api/auth/me was called; crisis log was NEVER sent
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(ENDPOINTS.AUTH_ME);
    expect(await getPendingHealthLogs()).toHaveLength(1);
  });

  it('submits eligible records normally when authenticated session matches record owner', async () => {
    setActiveUserId('warrior-1');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 3, bodyLocation: 'Legs' }, 'warrior-1');
    await savePendingHealthLog('SYMPTOM_LOG', { symptom: 'Headache', severity: 4 }, 'warrior-1');
    await savePendingHealthLog('HYDRATION_LOG', { amountMl: 500 }, 'warrior-1');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === ENDPOINTS.AUTH_ME) {
        return Promise.resolve(authResponse('warrior-1'));
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.synced).toBe(3);
    expect(result.offline).toBe(false);
    expect(result.unauthorized).toBe(false);

    const calledUrls = fetchMock.mock.calls.map(([url]) => url);
    expect(calledUrls).toEqual([
      ENDPOINTS.AUTH_ME,
      ENDPOINTS.CRISIS_LOG,
      ENDPOINTS.SYMPTOM_LOG,
      ENDPOINTS.HYDRATION_LOG,
    ]);
    expect(await getPendingHealthLogs()).toHaveLength(0);
  });

  it('prevents cross-account submission: zero submissions when Warrior A logs are in queue and Warrior B is authenticated', async () => {
    // Queued by Warrior A
    await savePendingHealthLog('CRISIS_LOG', { painScore: 9, bodyLocation: 'Chest' }, 'warrior-a');

    // Authenticated session belongs to Warrior B
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === ENDPOINTS.AUTH_ME) {
        return Promise.resolve(authResponse('warrior-b'));
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.synced).toBe(0);
    expect(result.skippedUnowned).toBe(1);
    // Only /api/auth/me was called; Warrior A's log was NEVER posted under Warrior B's session
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(ENDPOINTS.AUTH_ME);

    // Record remains safely in queue for Warrior A's session
    const remaining = await getPendingHealthLogs();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].ownerId).toBe('warrior-a');
  });

  it('skips legacy ownerless records and preserves them without automatic upload', async () => {
    // Legacy record without ownerId
    const db = await getDB();
    await db?.put('syncQueue', {
      id: 'crisis_legacy_1',
      type: 'CRISIS_LOG',
      payload: { painScore: 5, bodyLocation: 'Arm' },
      timestamp: Date.now(),
    });

    // Valid record for warrior-1
    await savePendingHealthLog('HYDRATION_LOG', { amountMl: 250 }, 'warrior-1');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === ENDPOINTS.AUTH_ME) {
        return Promise.resolve(authResponse('warrior-1'));
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    // Only warrior-1's record is synced
    expect(result.synced).toBe(1);
    expect(result.skippedUnowned).toBe(1);

    const remaining = await getPendingHealthLogs();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('crisis_legacy_1');
    expect(remaining[0].ownerId).toBeUndefined();
  });

  it('stops mid-batch on connectivity loss and keeps unsent entries queued', async () => {
    await savePendingHealthLog('CRISIS_LOG', { painScore: 2, bodyLocation: 'Back' }, 'warrior-1');
    await savePendingHealthLog('HYDRATION_LOG', { amountMl: 300 }, 'warrior-1');

    let postCallCount = 0;
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === ENDPOINTS.AUTH_ME) {
        return Promise.resolve(authResponse('warrior-1'));
      }
      postCallCount++;
      if (postCallCount === 1) {
        return Promise.resolve(okResponse());
      }
      return Promise.reject(new TypeError('Failed to fetch'));
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.synced).toBe(1);
    expect(result.offline).toBe(true);
    const remaining = await getPendingHealthLogs();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].type).toBe('HYDRATION_LOG');
  });

  it('skips entries claimed by the UI form so nothing is POSTed twice', async () => {
    const pending = await savePendingHealthLog('CRISIS_LOG', { painScore: 6, bodyLocation: 'Chest' }, 'warrior-1');
    claimPendingSync(pending.id);

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === ENDPOINTS.AUTH_ME) {
        return Promise.resolve(authResponse('warrior-1'));
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.synced).toBe(0);
    // Only /api/auth/me was called
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await getPendingHealthLogs()).toHaveLength(1);
  });

  it('deduplicates concurrent triggers into a single pass', async () => {
    await savePendingHealthLog('CRISIS_LOG', { painScore: 5, bodyLocation: 'Arm' }, 'warrior-1');

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === ENDPOINTS.AUTH_ME) {
        return authResponse('warrior-1');
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
      return okResponse();
    });
    vi.stubGlobal('fetch', fetchMock);

    const [a, b] = await Promise.all([syncPendingLogs(), syncPendingLogs()]);

    expect(a.synced).toBe(1);
    expect(b.synced).toBe(1);
    expect(await getPendingHealthLogs()).toHaveLength(0);
  });

  it('throws when attempting to save a pending health log without an established authenticated identity', async () => {
    localStorage.clear();
    await expect(
      savePendingHealthLog('CRISIS_LOG', { painScore: 5, bodyLocation: 'Leg' }),
    ).rejects.toThrow('Authenticated warrior identity is required to save an offline health log');
  });

  it('fails closed and submits zero records when /api/auth/me returns malformed JSON', async () => {
    setActiveUserId('warrior-1');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 7, bodyLocation: 'Back' }, 'warrior-1');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === ENDPOINTS.AUTH_ME) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => {
            throw new SyntaxError('Unexpected token < in JSON at position 0');
          },
        });
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.failed).toBe(1);
    expect(result.synced).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(ENDPOINTS.AUTH_ME);
    expect(await getPendingHealthLogs()).toHaveLength(1);
  });

  it('fails closed and submits zero records when /api/auth/me returns an empty or whitespace user ID', async () => {
    setActiveUserId('warrior-1');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 7, bodyLocation: 'Back' }, 'warrior-1');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === ENDPOINTS.AUTH_ME) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: '   ', role: 'WARRIOR' }),
        });
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.unauthorized).toBe(true);
    expect(result.synced).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(ENDPOINTS.AUTH_ME);
    expect(await getPendingHealthLogs()).toHaveLength(1);
  });
});
