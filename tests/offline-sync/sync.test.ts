import { beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';

import { getDB } from '@/lib/offline/db';
import { savePendingHealthLog, getPendingHealthLogs } from '@/lib/offline/healthLogs';
import { claimPendingSync, syncPendingLogs } from '@/lib/offline/sync';

const ENDPOINTS = {
  CRISIS_LOG: '/api/crisis-logs',
  SYMPTOM_LOG: '/api/symptom-logs',
  HYDRATION_LOG: '/api/hydration-logs',
};

/**
 * jsdom's navigator.onLine is a prototype getter; an own getter on the
 * instance shadows it, which lets a test simulate connectivity loss.
 */
function setOnline(onLine: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => onLine });
}

function okResponse() {
  return { ok: true, status: 201, json: async () => ({ id: 'server-1' }) };
}

beforeEach(async () => {
  vi.unstubAllGlobals();
  setOnline(true);
  const db = await getDB();
  if (db) await db.clear('syncQueue');
});

describe('syncPendingLogs', () => {
  it('reports offline and leaves the queue untouched when there is no connectivity', async () => {
    await savePendingHealthLog('CRISIS_LOG', { painScore: 8, bodyLocation: 'Chest' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    setOnline(false);

    const result = await syncPendingLogs();

    expect(result).toEqual({ synced: 0, failed: 0, offline: true, unauthorized: false });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await getPendingHealthLogs()).toHaveLength(1);
  });

  it('flushes every queued log to its endpoint and empties the queue', async () => {
    await savePendingHealthLog('CRISIS_LOG', { painScore: 3, bodyLocation: 'Legs' });
    await savePendingHealthLog('SYMPTOM_LOG', { symptom: 'Headache', severity: 4 });
    await savePendingHealthLog('HYDRATION_LOG', { amountMl: 500 });
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.synced).toBe(3);
    expect(result.offline).toBe(false);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      ENDPOINTS.CRISIS_LOG,
      ENDPOINTS.SYMPTOM_LOG,
      ENDPOINTS.HYDRATION_LOG,
    ]);
    expect(await getPendingHealthLogs()).toHaveLength(0);
  });

  it('stops mid-batch on connectivity loss and keeps the unsent entry queued', async () => {
    await savePendingHealthLog('CRISIS_LOG', { painScore: 2, bodyLocation: 'Back' });
    await savePendingHealthLog('HYDRATION_LOG', { amountMl: 300 });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(okResponse())
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(result.synced).toBe(1);
    expect(result.offline).toBe(true);
    const remaining = await getPendingHealthLogs();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].type).toBe('HYDRATION_LOG');
  });

  it('skips entries claimed by the UI form so nothing is POSTed twice', async () => {
    const pending = await savePendingHealthLog('CRISIS_LOG', { painScore: 6, bodyLocation: 'Chest' });
    claimPendingSync(pending.id);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await syncPendingLogs();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(await getPendingHealthLogs()).toHaveLength(1);
    expect(result.synced).toBe(0);
  });

  it('deduplicates concurrent triggers into a single pass', async () => {
    await savePendingHealthLog('CRISIS_LOG', { painScore: 5, bodyLocation: 'Arm' });
    const fetchMock = vi.fn().mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return okResponse();
    });
    vi.stubGlobal('fetch', fetchMock);

    const [a, b] = await Promise.all([syncPendingLogs(), syncPendingLogs()]);

    expect(a.synced).toBe(1);
    expect(b.synced).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await getPendingHealthLogs()).toHaveLength(0);
  });
});
