import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';

import { getDB } from '@/lib/offline/db';
import {
  savePendingHealthLog,
  getPendingHealthLogs,
  markEntryAttention,
  dismissPendingHealthLog,
  setActiveUserId,
} from '@/lib/offline/healthLogs';
import {
  AUTH_TIMEOUT_MS,
  MAX_TRANSIENT_RETRIES,
  SYNC_POST_TIMEOUT_MS,
  syncPendingLogs,
} from '@/lib/offline/sync';

function setOnline(onLine: boolean): void {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => onLine });
}

function okResponse(data: Record<string, unknown> = { id: 'server-1' }, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response;
}

function errorResponse(status: number, body: Record<string, unknown> = { code: 'ERROR', message: 'Rejected' }): Response {
  return {
    ok: false,
    status,
    json: async () => body,
  } as Response;
}

function authResponse(userId: string): Response {
  return okResponse({ id: userId, role: 'WARRIOR' }, 200);
}

describe('Offline Sync Reliability Gate (M1-P0A)', () => {
  beforeEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
    setOnline(true);
    const db = await getDB();
    if (db) await db.clear('syncQueue');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('bounds stalled /api/auth/me requests with AbortController and releases global sync lock for future runs', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await savePendingHealthLog('CRISIS_LOG', { painScore: 6, bodyLocation: 'Back' }, 'warrior-1');

    let authAttempt = 0;
    let capturedAuthSignal: AbortSignal | null | undefined;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        authAttempt += 1;
        if (authAttempt === 1) {
          capturedAuthSignal = init?.signal;
          return new Promise<Response>(() => {});
        }
        return Promise.resolve(authResponse('warrior-1'));
      }
      return Promise.resolve(okResponse({ id: 'srv-1' }, 201));
    });
    vi.stubGlobal('fetch', fetchMock);

    const firstSyncPromise = syncPendingLogs();
    // Concurrent call shares lock while auth request is pending
    expect(syncPendingLogs()).toBe(firstSyncPromise);

    await vi.advanceTimersByTimeAsync(AUTH_TIMEOUT_MS + 10);
    const firstResult = await firstSyncPromise;

    expect(capturedAuthSignal).toBeInstanceOf(AbortSignal);
    expect(capturedAuthSignal?.aborted).toBe(true);
    expect(firstResult.offline).toBe(true);
    expect(firstResult.unknownOutcome).toBe(1);
    expect(firstResult.synced).toBe(0);
    expect(await getPendingHealthLogs('warrior-1')).toHaveLength(1);

    // Lock MUST be released so the next sync attempt proceeds normally and succeeds
    const secondResult = await syncPendingLogs();
    expect(secondResult.synced).toBe(1);
    expect(secondResult.offline).toBe(false);
    expect(await getPendingHealthLogs('warrior-1')).toHaveLength(0);
  });

  it('bounds stalled health-log POST requests, marks unknownOutcome, and preserves exact clientLogId on retry', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const saved = await savePendingHealthLog(
      'CRISIS_LOG',
      { painScore: 7, bodyLocation: 'Chest', loggedAt: '2026-12-01T08:00:00.000Z' },
      'warrior-1',
    );

    const postedClientLogIds: string[] = [];
    let postAttempt = 0;
    let capturedPostSignal: AbortSignal | null | undefined;

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(authResponse('warrior-1'));
      }
      if (url === '/api/crisis-logs') {
        postAttempt += 1;
        const body = JSON.parse(String(init?.body ?? '{}')) as { clientLogId?: string };
        if (body.clientLogId) postedClientLogIds.push(body.clientLogId);
        if (postAttempt === 1) {
          capturedPostSignal = init?.signal;
          return new Promise<Response>(() => {});
        }
        return Promise.resolve(okResponse({ id: 'crisis-srv-1' }, 201));
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const firstPromise = syncPendingLogs();
    await vi.advanceTimersByTimeAsync(SYNC_POST_TIMEOUT_MS + 10);
    const firstResult = await firstPromise;

    expect(capturedPostSignal).toBeInstanceOf(AbortSignal);
    expect(capturedPostSignal?.aborted).toBe(true);
    expect(firstResult.unknownOutcome).toBe(1);
    expect(firstResult.synced).toBe(0);

    // Entry kept with exact same ID and not marked permanent failure
    const queuedAfterTimeout = await getPendingHealthLogs('warrior-1');
    expect(queuedAfterTimeout).toHaveLength(1);
    expect(queuedAfterTimeout[0].id).toBe(saved.id);
    expect(queuedAfterTimeout[0].needsAttention).toBeUndefined();

    // Retry succeeds and sends exact same clientLogId
    const secondResult = await syncPendingLogs();
    expect(secondResult.synced).toBe(1);
    expect(postedClientLogIds).toEqual([saved.id, saved.id]);
    expect(await getPendingHealthLogs('warrior-1')).toHaveLength(0);
  });

  it.each([400, 403, 409, 422])(
    'marks permanent HTTP %i error as needsAttention, preserves entry, and stops background retries',
    async (statusCode) => {
      const saved = await savePendingHealthLog(
        'SYMPTOM_LOG',
        { symptom: 'Fever', severity: 6, loggedAt: '2026-12-01T08:00:00.000Z' },
        'warrior-1',
      );

      let postCalls = 0;
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (url === '/api/auth/me') return Promise.resolve(authResponse('warrior-1'));
        if (url === '/api/symptom-logs') {
          postCalls += 1;
          return Promise.resolve(errorResponse(statusCode));
        }
        return Promise.resolve(okResponse());
      });
      vi.stubGlobal('fetch', fetchMock);

      const first = await syncPendingLogs();
      expect(first.failed).toBe(1);
      expect(first.needsAttention).toBe(1);
      expect(postCalls).toBe(1);

      const stored = await getPendingHealthLogs('warrior-1');
      expect(stored).toHaveLength(1);
      expect(stored[0].id).toBe(saved.id);
      expect(stored[0].needsAttention).toBe(true);
      expect(stored[0].lastErrorStatus).toBe(statusCode);

      // Subsequent background sync skips entry completely instead of retrying indefinitely
      const second = await syncPendingLogs();
      expect(second.needsAttention).toBe(1);
      expect(second.failed).toBe(0);
      expect(postCalls).toBe(1);
    },
  );

  it('handles 200 (idempotent duplicate) and 201 (created) as acknowledged and clears queue', async () => {
    await savePendingHealthLog('HYDRATION_LOG', { amountMl: 300, loggedAt: '2026-12-01T08:00:00.000Z' }, 'warrior-1');
    await savePendingHealthLog('HYDRATION_LOG', { amountMl: 500, loggedAt: '2026-12-01T08:05:00.000Z' }, 'warrior-1');

    let idx = 0;
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') return Promise.resolve(authResponse('warrior-1'));
      idx += 1;
      return Promise.resolve(okResponse({ id: `hyd-${idx}` }, idx === 1 ? 200 : 201));
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();
    expect(result.synced).toBe(2);
    expect(result.failed).toBe(0);
    expect(await getPendingHealthLogs('warrior-1')).toHaveLength(0);
  });

  it('stops batch immediately on mid-batch 401 and preserves remaining records without marking needsAttention', async () => {
    const first = await savePendingHealthLog('CRISIS_LOG', { painScore: 4, bodyLocation: 'Arm' }, 'warrior-1');
    const second = await savePendingHealthLog('HYDRATION_LOG', { amountMl: 400 }, 'warrior-1');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') return Promise.resolve(authResponse('warrior-1'));
      if (url === '/api/crisis-logs') return Promise.resolve(errorResponse(401));
      return Promise.resolve(okResponse({}, 201));
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();
    expect(result.unauthorized).toBe(true);
    expect(result.failed).toBe(1);
    expect(result.synced).toBe(0);

    // /api/hydration-logs must NOT be attempted after 401
    expect(fetchMock.mock.calls.map(([u]) => u)).toEqual(['/api/auth/me', '/api/crisis-logs']);

    const remaining = await getPendingHealthLogs('warrior-1');
    expect(remaining.map((r) => r.id).sort()).toEqual([first.id, second.id].sort());
    expect(remaining.every((r) => !r.needsAttention)).toBe(true);
  });

  it.each([408, 429, 503])(
    'performs bounded retry on HTTP %i when clientLogId exists, and stops after MAX_TRANSIENT_RETRIES',
    async (statusCode) => {
      const saved = await savePendingHealthLog(
        'CRISIS_LOG',
        { painScore: 5, bodyLocation: 'Legs', loggedAt: '2026-12-01T08:00:00.000Z' },
        'warrior-1',
      );

      let attempts = 0;
      const seenIds: string[] = [];
      const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
        if (url === '/api/auth/me') return Promise.resolve(authResponse('warrior-1'));
        if (url === '/api/crisis-logs') {
          attempts += 1;
          const body = JSON.parse(String(init?.body ?? '{}')) as { clientLogId?: string };
          if (body.clientLogId) seenIds.push(body.clientLogId);
          return Promise.resolve(errorResponse(statusCode));
        }
        return Promise.resolve(okResponse());
      });
      vi.stubGlobal('fetch', fetchMock);

      for (let i = 0; i < MAX_TRANSIENT_RETRIES; i += 1) {
        const res = await syncPendingLogs();
        expect(res.failed).toBe(1);
      }
      expect(attempts).toBe(MAX_TRANSIENT_RETRIES);
      expect(seenIds).toEqual(Array(MAX_TRANSIENT_RETRIES).fill(saved.id));

      // After reaching MAX_TRANSIENT_RETRIES, entry is flagged for attention and no further POSTs are made
      const stored = await getPendingHealthLogs('warrior-1');
      expect(stored).toHaveLength(1);
      expect(stored[0].needsAttention).toBe(true);
      expect(stored[0].retryCount).toBe(MAX_TRANSIENT_RETRIES);

      const postLimit = await syncPendingLogs();
      expect(postLimit.needsAttention).toBe(1);
      expect(attempts).toBe(MAX_TRANSIENT_RETRIES);
    },
  );

  it('recovers cleanly on a subsequent sync when a 503 transient failure turns into 201 with the same clientLogId', async () => {
    const saved = await savePendingHealthLog(
      'HYDRATION_LOG',
      { amountMl: 350, loggedAt: '2026-12-01T08:00:00.000Z' },
      'warrior-1',
    );

    let postAttempt = 0;
    const seenIds: string[] = [];
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') return Promise.resolve(authResponse('warrior-1'));
      if (url === '/api/hydration-logs') {
        postAttempt += 1;
        const body = JSON.parse(String(init?.body ?? '{}')) as { clientLogId?: string };
        if (body.clientLogId) seenIds.push(body.clientLogId);
        if (postAttempt === 1) return Promise.resolve(errorResponse(503));
        return Promise.resolve(okResponse({ id: 'hyd-ok' }, 201));
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await syncPendingLogs();
    expect(first.failed).toBe(1);
    const queued = await getPendingHealthLogs('warrior-1');
    expect(queued).toHaveLength(1);
    expect(queued[0].needsAttention).toBeFalsy();
    expect(queued[0].retryCount).toBe(1);

    const second = await syncPendingLogs();
    expect(second.synced).toBe(1);
    expect(seenIds).toEqual([saved.id, saved.id]);
    expect(await getPendingHealthLogs('warrior-1')).toHaveLength(0);
  });

  it('enforces owner isolation on markEntryAttention and dismissPendingHealthLog', async () => {
    setActiveUserId('warrior-a');
    const entryA = await savePendingHealthLog('CRISIS_LOG', { painScore: 8, bodyLocation: 'Chest' }, 'warrior-a');

    // Warrior B cannot mark or dismiss Warrior A's record
    await markEntryAttention(entryA.id, true, 'warrior-b', 403, 'tamper');
    expect((await getPendingHealthLogs('warrior-a'))[0].needsAttention).toBeUndefined();

    const dismissedByB = await dismissPendingHealthLog(entryA.id, 'warrior-b');
    expect(dismissedByB).toBe(false);
    expect(await getPendingHealthLogs('warrior-a')).toHaveLength(1);

    // Owner Warrior A can mark and dismiss their own record
    await markEntryAttention(entryA.id, true, 'warrior-a', 409, 'conflict');
    expect((await getPendingHealthLogs('warrior-a'))[0].needsAttention).toBe(true);

    const dismissedByA = await dismissPendingHealthLog(entryA.id, 'warrior-a');
    expect(dismissedByA).toBe(true);
    expect(await getPendingHealthLogs('warrior-a')).toHaveLength(0);
  });
});
