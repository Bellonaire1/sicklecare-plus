import { beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';

import { getDB } from '@/lib/offline/db';
import {
  savePendingHealthLog,
  getPendingHealthLogs,
  setActiveUserId,
  generateSecureEventId,
} from '@/lib/offline/healthLogs';
import { syncPendingLogs, getSyncEndpointForEntry } from '@/lib/offline/sync';

function setOnline(onLine: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => onLine });
}

function okResponse(data: Record<string, unknown> = { id: 'log-123' }, status = 200) {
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

describe('Medication Offline Sync & Owner Isolation (Phase C)', () => {
  it('correctly maps MEDICATION_LOG entries to /api/medications/[id]/log', () => {
    const endpoint = getSyncEndpointForEntry({
      type: 'MEDICATION_LOG',
      payload: { medicationId: 'med-alpha', status: 'TAKEN' },
    });
    expect(endpoint).toBe('/api/medications/med-alpha/log');

    const invalidEndpoint = getSyncEndpointForEntry({
      type: 'MEDICATION_LOG',
      payload: {},
    });
    expect(invalidEndpoint).toBeNull();
  });

  it('saves pending MEDICATION_LOG with ownerId in IndexedDB', async () => {
    setActiveUserId('warrior-alpha');
    const entry = await savePendingHealthLog('MEDICATION_LOG', {
      medicationId: 'med-1',
      status: 'TAKEN',
      scheduledTime: '08:00',
    });

    expect(entry.type).toBe('MEDICATION_LOG');
    expect(entry.ownerId).toBe('warrior-alpha');
    expect(entry.payload.status).toBe('TAKEN');

    const pending = await getPendingHealthLogs();
    expect(pending).toHaveLength(1);
    expect(pending[0].type).toBe('MEDICATION_LOG');
  });

  it('generates cryptographically random UUID event IDs using Web Crypto without Math.random (Task 2)', async () => {
    setActiveUserId('warrior-alpha');
    const entry = await savePendingHealthLog('MEDICATION_LOG', {
      medicationId: 'med-crypto',
      status: 'TAKEN',
    });

    // ID should match medication_log_<timestamp>_<crypto-uuid-or-hex>
    expect(entry.id).toMatch(/^medication_log_\d+_[0-9a-fA-F-]+$/);
    const suffix = entry.id.split('_').slice(2).join('_');
    // Confirms cryptographic randomness length (UUID is 36 chars or 32 hex chars, not 6 char Math.random)
    expect(suffix.length).toBeGreaterThanOrEqual(16);
  });

  it('flushes pending medication log to API when online and authenticated as owner', async () => {
    setActiveUserId('warrior-alpha');
    await savePendingHealthLog('MEDICATION_LOG', {
      medicationId: 'med-100',
      status: 'TAKEN',
      scheduledTime: '08:00',
    }, 'warrior-alpha');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(authResponse('warrior-alpha'));
      }
      if (url === '/api/medications/med-100/log') {
        return Promise.resolve(okResponse({ id: 'server-log-1', status: 'TAKEN' }, 201));
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.synced).toBe(1);
    expect(result.failed).toBe(0);
    expect(result.offline).toBe(false);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/medications/med-100/log',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: expect.stringContaining('"clientLogId":'),
      }),
    );

    // Queue must be empty after successful sync
    const remaining = await getPendingHealthLogs();
    expect(remaining).toHaveLength(0);
  });

  it('removes entry from queue when server returns HTTP 200 (verified duplicate)', async () => {
    setActiveUserId('warrior-alpha');
    await savePendingHealthLog('MEDICATION_LOG', {
      medicationId: 'med-200',
      status: 'TAKEN',
    }, 'warrior-alpha');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') return Promise.resolve(authResponse('warrior-alpha'));
      if (url === '/api/medications/med-200/log') {
        // Idempotent duplicate returns 200
        return Promise.resolve(okResponse({ id: 'existing-log', status: 'TAKEN' }, 200));
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();
    expect(result.synced).toBe(1);
    expect(await getPendingHealthLogs()).toHaveLength(0);
  });

  it('retains entry in queue when server responds with 409 conflict or 500 error', async () => {
    setActiveUserId('warrior-alpha');
    await savePendingHealthLog('MEDICATION_LOG', {
      medicationId: 'med-error',
      status: 'TAKEN',
    }, 'warrior-alpha');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') return Promise.resolve(authResponse('warrior-alpha'));
      if (url === '/api/medications/med-error/log') {
        return Promise.resolve({ ok: false, status: 409, json: async () => ({ code: 'ID_CONFLICT' }) });
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();
    expect(result.failed).toBe(1);
    expect(result.synced).toBe(0);

    // Queue entry MUST remain intact
    const remaining = await getPendingHealthLogs();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].payload.medicationId).toBe('med-error');
  });

  it('strictly prevents cross-account submission: Warrior Alpha medication logs are NOT sent when Warrior Beta is logged in', async () => {
    // Queued under Warrior Alpha
    await savePendingHealthLog('MEDICATION_LOG', {
      medicationId: 'med-alpha-exclusive',
      status: 'TAKEN',
    }, 'warrior-alpha');

    // Authenticated session belongs to Warrior Beta
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(authResponse('warrior-beta'));
      }
      return Promise.resolve(okResponse());
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.synced).toBe(0);
    expect(result.skippedUnowned).toBe(1);

    // /api/medications/... was NEVER called
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/me');

    // Record remains safely in queue for Warrior Alpha
    const remaining = await getPendingHealthLogs();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].ownerId).toBe('warrior-alpha');
  });

  it('preserves pending medication logs in queue during offline state', async () => {
    setActiveUserId('warrior-alpha');
    await savePendingHealthLog('MEDICATION_LOG', {
      medicationId: 'med-offline',
      status: 'SKIPPED',
    });

    setOnline(false);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.offline).toBe(true);
    expect(result.synced).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();

    const remaining = await getPendingHealthLogs();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].payload.medicationId).toBe('med-offline');
  });

  describe('Cryptographic Event ID Safety & Fail-Closed Behavior', () => {
    it('uses crypto.randomUUID when available with expected prefix and timestamp', () => {
      const mockUuid = '11111111-2222-3333-4444-555555555555';
      const originalCrypto = globalThis.crypto;
      try {
        vi.stubGlobal('crypto', {
          randomUUID: () => mockUuid,
          getRandomValues: originalCrypto?.getRandomValues.bind(originalCrypto),
        });
        const id = generateSecureEventId('MEDICATION_LOG', 1700000000000);
        expect(id).toBe(`medication_log_1700000000000_${mockUuid}`);
      } finally {
        vi.stubGlobal('crypto', originalCrypto);
      }
    });

    it('falls back to crypto.getRandomValues (16 hex bytes) when randomUUID is unavailable', () => {
      const originalCrypto = globalThis.crypto;
      try {
        vi.stubGlobal('crypto', {
          randomUUID: undefined,
          getRandomValues: (arr: Uint8Array) => {
            arr.fill(0xab);
            return arr;
          },
        });
        const id = generateSecureEventId('MEDICATION_LOG', 1700000000000);
        const expectedHex = 'ab'.repeat(16);
        expect(id).toBe(`medication_log_1700000000000_${expectedHex}`);
      } finally {
        vi.stubGlobal('crypto', originalCrypto);
      }
    });

    it('fails closed and throws an Error when cryptographically secure randomness is absent', () => {
      const originalCrypto = globalThis.crypto;
      try {
        vi.stubGlobal('crypto', undefined);
        expect(() => generateSecureEventId('MEDICATION_LOG', 1700000000000)).toThrow(
          'Cryptographically secure randomness is unavailable in this environment',
        );
      } finally {
        vi.stubGlobal('crypto', originalCrypto);
      }
    });

    it('fails closed and does NOT insert into IndexedDB queue if event ID generation fails', async () => {
      setActiveUserId('warrior-alpha');
      const originalCrypto = globalThis.crypto;
      try {
        vi.stubGlobal('crypto', undefined);
        await expect(
          savePendingHealthLog('MEDICATION_LOG', { medicationId: 'med-1', status: 'TAKEN' }),
        ).rejects.toThrow('Cryptographically secure randomness is unavailable in this environment');

        // Queue MUST remain empty — never store newly generated weak IDs
        const pending = await getPendingHealthLogs();
        expect(pending).toHaveLength(0);
      } finally {
        vi.stubGlobal('crypto', originalCrypto);
      }
    });

    it('keeps event in IndexedDB queue when server returns 409 ID_CONFLICT during sync', async () => {
      setActiveUserId('warrior-alpha');
      await savePendingHealthLog('MEDICATION_LOG', {
        medicationId: 'med-conflict',
        status: 'TAKEN',
      });

      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (url === '/api/auth/me') {
          return Promise.resolve(authResponse('warrior-alpha'));
        }
        if (url.includes('/api/medications/med-conflict/log')) {
          // Server reports 409 ID_CONFLICT
          return Promise.resolve({
            ok: false,
            status: 409,
            json: async () => ({ code: 'ID_CONFLICT', message: 'Event ID collision' }),
          });
        }
        return Promise.resolve(okResponse());
      });
      vi.stubGlobal('fetch', fetchMock);

      const result = await syncPendingLogs();
      expect(result.failed).toBe(1);
      expect(result.synced).toBe(0);

      // 409 conflict event MUST be kept in IndexedDB queue, not deleted
      const remaining = await getPendingHealthLogs();
      expect(remaining).toHaveLength(1);
      expect(remaining[0].payload.medicationId).toBe('med-conflict');
    });
  });
});
