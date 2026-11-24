import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach } from 'vitest';
import {
  savePendingHealthLog,
  getPendingHealthLogs,
  clearLocalHealthLogs,
  countPendingHealthLogs,
  setActiveUserId,
  getActiveUserId,
} from '@/lib/offline/healthLogs';
import { getDB } from '@/lib/offline/db';

describe('Offline Storage User Isolation and Safe Lifecycle (Prompt 03BF)', () => {
  beforeEach(async () => {
    localStorage.clear();
    const db = await getDB();
    if (db) {
      await db.clear('syncQueue');
    }
  });

  it('saves pending logs tagged with the active warrior ownerId', async () => {
    setActiveUserId('warrior-user-a');
    expect(getActiveUserId()).toBe('warrior-user-a');

    const entry = await savePendingHealthLog('MEDICATION_LOG', {
      medicationId: 'med-1',
      status: 'TAKEN',
    });

    expect(entry.ownerId).toBe('warrior-user-a');
    expect(entry.type).toBe('MEDICATION_LOG');
  });

  it('strictly isolates User A logs from User B queries', async () => {
    // User A logs an entry
    setActiveUserId('warrior-user-a');
    await savePendingHealthLog('MEDICATION_LOG', { medicationId: 'med-1', status: 'TAKEN' }, 'warrior-user-a');

    // User B logs an entry
    setActiveUserId('warrior-user-b');
    await savePendingHealthLog('MEDICATION_LOG', { medicationId: 'med-2', status: 'SKIPPED' }, 'warrior-user-b');

    // Query scoped to User A
    const logsA = await getPendingHealthLogs('warrior-user-a');
    expect(logsA).toHaveLength(1);
    expect(logsA[0].ownerId).toBe('warrior-user-a');
    expect(logsA[0].payload.medicationId).toBe('med-1');

    // Query scoped to User B
    const logsB = await getPendingHealthLogs('warrior-user-b');
    expect(logsB).toHaveLength(1);
    expect(logsB[0].ownerId).toBe('warrior-user-b');
    expect(logsB[0].payload.medicationId).toBe('med-2');
  });

  it('clearing User A logs on deletion never touches User B pending records', async () => {
    await savePendingHealthLog('CRISIS_LOG', { painScore: 7 }, 'warrior-user-a');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 4 }, 'warrior-user-b');

    const countBeforeA = await countPendingHealthLogs('warrior-user-a');
    const countBeforeB = await countPendingHealthLogs('warrior-user-b');
    expect(countBeforeA).toBe(1);
    expect(countBeforeB).toBe(1);

    // Perform account erasure cleanup for User A only
    const clearResult = await clearLocalHealthLogs('warrior-user-a');
    expect(clearResult.success).toBe(true);
    expect(clearResult.clearedCount).toBe(1);

    // User A queue is empty; User B queue is completely preserved
    const countAfterA = await countPendingHealthLogs('warrior-user-a');
    const countAfterB = await countPendingHealthLogs('warrior-user-b');
    expect(countAfterA).toBe(0);
    expect(countAfterB).toBe(1);
  });

  it('clearing active session identity does NOT delete pending offline records', async () => {
    setActiveUserId('warrior-user-a');
    await savePendingHealthLog('MEDICATION_LOG', { medicationId: 'med-1', status: 'TAKEN' }, 'warrior-user-a');

    // Simulate session logout / expiry (clearing memory/localStorage active user)
    setActiveUserId(null);
    expect(getActiveUserId()).toBeNull();

    // The logs remain safely stored in IndexedDB under ownerId for recovery upon re-login
    const logsA = await getPendingHealthLogs('warrior-user-a');
    expect(logsA).toHaveLength(1);
  });
});
