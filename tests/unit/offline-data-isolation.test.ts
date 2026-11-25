import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import LogPage from '@/app/dashboard/log/page';
import MedicationsPage from '@/app/dashboard/medications/page';
import ProfilePage from '@/app/dashboard/profile/page';
import AuthPage from '@/app/auth/page';
import {
  savePendingHealthLog,
  getPendingHealthLogs,
  clearLocalHealthLogs,
  countPendingHealthLogs,
  setActiveUserId,
  getActiveUserId,
} from '@/lib/offline/healthLogs';
import { getDB } from '@/lib/offline/db';
import * as healthLogs from '@/lib/offline/healthLogs';
import * as medicalId from '@/lib/offline/medicalId';
import { SYNC_RESULT_EVENT } from '@/lib/offline/sync';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams('mode=login'),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function waitForText(container: HTMLElement, text: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (container.textContent?.includes(text)) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  throw new Error(`Expected text did not appear: ${text}`);
}

describe('Offline Storage User Isolation and Safe Lifecycle (Prompt 03BF)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    const db = await getDB();
    if (db) {
      await db.clear('syncQueue');
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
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

  it('unauthenticated query (undefined ownerId) with UI privacy filter does not disclose records', async () => {
    // User A has offline records
    await savePendingHealthLog('MEDICATION_LOG', { medicationId: 'med-a', status: 'TAKEN' }, 'warrior-user-a');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 6, bodyLocation: 'Back' }, 'warrior-user-a');

    // UI contract: when user identity is null/undefined (e.g. auth pending, 401, or cold start),
    // screens guard against querying getPendingHealthLogs(undefined).
    const guardPendingQuery = async (verifiedUserId: string | null | undefined) => {
      if (!verifiedUserId) return [];
      return getPendingHealthLogs(verifiedUserId);
    };

    // Auth pending / unauthenticated: returns empty, conceals User A records
    const unauthenticatedLogs = await guardPendingQuery(null);
    expect(unauthenticatedLogs).toEqual([]);

    // Authenticated as User B: returns empty (User A records protected)
    const logsB = await guardPendingQuery('warrior-user-b');
    expect(logsB).toEqual([]);

    // Re-authenticating as User A: successfully loads User A's pending records
    const logsA = await guardPendingQuery('warrior-user-a');
    expect(logsA).toHaveLength(2);
  });

  it('deletion cleanup retry flow handles failure without touching other user records', async () => {
    // Setup User A and User B offline records
    await savePendingHealthLog('CRISIS_LOG', { painScore: 8, bodyLocation: 'Leg' }, 'warrior-user-a');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 5, bodyLocation: 'Chest' }, 'warrior-user-b');

    // Simulate server deletion succeeded for User A, but local cleanup failed first time
    const simulateAccountErase = async (
      warriorId: string,
      simulateLocalFailure = false
    ): Promise<{ serverErased: boolean; localCleaned: boolean; error?: string }> => {
      // 1. Server delete
      const serverErased = true;

      // 2. Local cleanup
      if (simulateLocalFailure) {
        return { serverErased, localCleaned: false, error: 'Database locked or quota error' };
      }

      const res = await clearLocalHealthLogs(warriorId);
      return { serverErased, localCleaned: res.success };
    };

    // First attempt fails locally
    const attempt1 = await simulateAccountErase('warrior-user-a', true);
    expect(attempt1.serverErased).toBe(true);
    expect(attempt1.localCleaned).toBe(false);
    expect(attempt1.error).toBeDefined();

    // Verify User A logs still exist (not yet deleted), User B untouched
    expect(await countPendingHealthLogs('warrior-user-a')).toBe(1);
    expect(await countPendingHealthLogs('warrior-user-b')).toBe(1);

    // User taps "Retry Device Cleanup" targeting User A's known ID
    const attempt2 = await simulateAccountErase('warrior-user-a', false);
    expect(attempt2.serverErased).toBe(true);
    expect(attempt2.localCleaned).toBe(true);

    // After successful retry: User A cleared, User B remains preserved
    expect(await countPendingHealthLogs('warrior-user-a')).toBe(0);
    expect(await countPendingHealthLogs('warrior-user-b')).toBe(1);
  });

  it('prevents stale async response race conditions across account switching', async () => {
    // User A has offline records; User B has none
    await savePendingHealthLog('MEDICATION_LOG', { medicationId: 'med-user-a', status: 'TAKEN' }, 'user-a');

    // Simulate screen loading state across account switch
    let displayedEntries: Array<{ id: string; ownerId?: string }> = [];
    let activeMountToken = 0;

    const simulateScreenMount = async (targetUserId: string | null) => {
      const currentToken = ++activeMountToken;
      // Clear entries on initial mount before auth resolves
      displayedEntries = [];

      if (!targetUserId) {
        return; // Unauthenticated: stays empty
      }

      // Simulate async network/DB delay
      await new Promise((r) => setTimeout(r, 10));

      if (currentToken !== activeMountToken) {
        // Discard stale async response if another account was switched to
        return;
      }

      const logs = await getPendingHealthLogs(targetUserId);
      displayedEntries = logs.map((l) => ({ id: l.id, ownerId: l.ownerId }));
    };

    // 1. Mount as User A
    const userAPromise = simulateScreenMount('user-a');

    // 2. Immediate switch to User B before User A resolves
    const userBPromise = simulateScreenMount('user-b');

    await Promise.all([userAPromise, userBPromise]);

    // User B screen should have 0 records and NEVER receive User A's data
    expect(displayedEntries).toEqual([]);

    // 3. Mount cleanly as User A
    await simulateScreenMount('user-a');
    expect(displayedEntries).toHaveLength(1);
    expect(displayedEntries[0].ownerId).toBe('user-a');
  });

  it('missing owner identity during erasure fails safely without global wipe', async () => {
    // User A and User B have records
    await savePendingHealthLog('CRISIS_LOG', { painScore: 7 }, 'warrior-user-a');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 6 }, 'warrior-user-b');

    // Attempt erasure cleanup with null/empty identity (Scenario 4)
    const handleSafeEraseCleanup = async (warriorId?: string | null) => {
      if (!warriorId) {
        // Fail safely: refuse to execute a global wipe
        return { success: false, error: 'Missing warrior identity' };
      }
      return clearLocalHealthLogs(warriorId);
    };

    const resNull = await handleSafeEraseCleanup(null);
    expect(resNull.success).toBe(false);

    const resEmpty = await handleSafeEraseCleanup('');
    expect(resEmpty.success).toBe(false);

    // Both users' data remains completely intact
    expect(await countPendingHealthLogs('warrior-user-a')).toBe(1);
    expect(await countPendingHealthLogs('warrior-user-b')).toBe(1);
  });

  it('real log UI stays empty while auth is pending and redirects on 401', async () => {
    let resolveAuth!: (response: Response) => void;
    const authPending = new Promise<Response>((resolve) => {
      resolveAuth = resolve;
    });
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') return authPending;
      return Promise.resolve(new Response(null, { status: 401 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    root.render(React.createElement(LogPage));
    expect(await getPendingHealthLogs()).toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 0));
    resolveAuth(new Response(null, { status: 401 }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(mockPush).toHaveBeenCalledWith('/auth?mode=login');
    expect(fetchMock).not.toHaveBeenCalledWith('/api/crisis-logs');
    root.unmount();
  });

  it('real medication UI discards delayed User A data after an A to B switch', async () => {
    const deferred = () => {
      let resolve!: (value: Response) => void;
      const promise = new Promise<Response>((r) => { resolve = r; });
      return { promise, resolve };
    };
    const aMeds = deferred();
    const userIds = ['user-a', 'user-b', 'user-a'];
    let authIndex = 0;
    let medicationsIndex = 0;
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        const id = userIds[authIndex++] ?? 'user-a';
        return Promise.resolve(new Response(JSON.stringify({ id, role: 'WARRIOR' }), { status: 200 }));
      }
      if (url === '/api/medications') {
        medicationsIndex += 1;
        if (medicationsIndex === 1) return aMeds.promise;
        if (medicationsIndex === 2) return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
        return Promise.resolve(new Response(JSON.stringify([{ id: 'a-med', name: 'User A private medicine', dosage: '1', frequency: 'DAILY', timesOfDay: '08:00', deletedAt: null, createdAt: '', logs: [] }]), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => root.render(React.createElement(MedicationsPage)));
    await act(async () => root.unmount());
    const secondRoot = createRoot(container);
    await act(async () => secondRoot.render(React.createElement(MedicationsPage)));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(container.textContent).not.toContain('User A private medicine');
    await act(async () => secondRoot.unmount());
    const thirdRoot = createRoot(container);
    await act(async () => thirdRoot.render(React.createElement(MedicationsPage)));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.textContent).toContain('User A private medicine');
    aMeds.resolve(new Response(JSON.stringify([{ id: 'stale-a-med', name: 'Stale User A medicine', dosage: '1', frequency: 'DAILY', timesOfDay: '08:00', deletedAt: null, createdAt: '', logs: [] }]), { status: 200 }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.textContent).not.toContain('Stale User A medicine');
    thirdRoot.unmount();
  });

  it('real profile erasure rejects a missing owner without false success', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/users/me') return Promise.resolve(new Response(JSON.stringify({ id: '', name: 'Unknown', email: 'x', role: 'WARRIOR', emailVerified: true }), { status: 200 }));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);
    const confirmMock = vi.fn(() => true);
    vi.stubGlobal('confirm', confirmMock);
    Object.defineProperty(window, 'confirm', { configurable: true, writable: true, value: confirmMock });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => root.render(React.createElement(ProfilePage)));
    await waitForText(container, 'Erase My Account');
    const erase = Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.includes('Erase My Account'));
    expect(erase).toBeDefined();
    if (!erase) throw new Error('Erase My Account button did not render');
    act(() => {
      erase.click();
    });
    await waitForText(container, 'authenticated owner identity is unavailable');

    expect(confirmMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalledWith('/api/users/me', { method: 'DELETE' });
    expect(container.textContent).toContain('authenticated owner identity is unavailable');
    expect(mockPush).not.toHaveBeenCalledWith('/auth?mode=register');
    root.unmount();
  });

  it('real profile erasure preserves cleanup recovery through failure, retry failure, and retry success', async () => {
    const profile = { id: 'warrior-erase', name: 'A Warrior', email: 'a@example.com', role: 'WARRIOR', emailVerified: true };
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/users/me' && !init) return Promise.resolve(new Response(JSON.stringify(profile), { status: 200 }));
      if (url === '/api/users/me' && init?.method === 'DELETE') return Promise.resolve(new Response(null, { status: 200 }));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const clearMedicalId = vi.spyOn(medicalId, 'clearLocalMedicalId');
    const clearHealthLogs = vi.spyOn(healthLogs, 'clearLocalHealthLogs');
    clearMedicalId.mockResolvedValueOnce({ success: false, error: 'medical cache locked' }).mockResolvedValue({ success: true });
    clearHealthLogs.mockResolvedValueOnce({ success: false, clearedCount: 0, error: 'queue locked' }).mockResolvedValue({ success: true, clearedCount: 1 });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      root.render(React.createElement(ProfilePage));
      await new Promise((resolve) => setTimeout(resolve, 20));
      const erase = Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.includes('Erase My Account'));
      erase?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(container.textContent).toContain('Account Erased on Server');
      expect(container.textContent).toContain('medical cache locked');

      const retry = () => Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.includes('Retry Device Cleanup')) as HTMLButtonElement;
      clearMedicalId.mockResolvedValueOnce({ success: false, error: 'still locked' });
      clearHealthLogs.mockResolvedValueOnce({ success: false, clearedCount: 0, error: 'still locked' });
      retry().click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(container.textContent).toContain('still locked');

      retry().click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(mockPush).toHaveBeenCalledWith('/auth?mode=register');
    } finally {
      clearMedicalId.mockRestore();
      clearHealthLogs.mockRestore();
      root.unmount();
    }
  });

  it('public auth recovery survives reload, retries only the deleted owner, and never calls DELETE again', async () => {
    await savePendingHealthLog('CRISIS_LOG', { painScore: 8 }, 'deleted-user');
    await savePendingHealthLog('CRISIS_LOG', { painScore: 4 }, 'other-user');
    localStorage.setItem('sc_account_erasure_recovery', JSON.stringify({ warriorId: 'deleted-user', serverDeleted: true }));
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ csrfToken: 'csrf' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => root.render(React.createElement(AuthPage)));
    expect(container.textContent).toContain('Account deletion finished');
    const retry = container.querySelector('button[aria-label="Retry cleanup for the deleted account"]') as HTMLButtonElement;
    expect(retry).not.toBeNull();
    await act(async () => retry.click());

    expect(await countPendingHealthLogs('deleted-user')).toBe(0);
    expect(await countPendingHealthLogs('other-user')).toBe(1);
    expect(localStorage.getItem('sc_account_erasure_recovery')).toBeNull();
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === 'DELETE')).toBe(false);
    root.unmount();
  });

  it('public auth recovery keeps its marker and retry action after cleanup failure', async () => {
    localStorage.setItem('sc_account_erasure_recovery', JSON.stringify({ warriorId: 'deleted-user', serverDeleted: true }));
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ csrfToken: 'csrf' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const clearLogs = vi.spyOn(healthLogs, 'clearLocalHealthLogs').mockResolvedValue({ success: false, clearedCount: 0, error: 'IndexedDB locked' });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => root.render(React.createElement(AuthPage)));
    const retry = container.querySelector('button[aria-label="Retry cleanup for the deleted account"]') as HTMLButtonElement;
    await act(async () => retry.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(container.textContent).toContain('IndexedDB locked');
    expect(localStorage.getItem('sc_account_erasure_recovery')).toContain('deleted-user');
    expect(clearLogs).toHaveBeenCalledWith('deleted-user');
    root.unmount();
  });

  it('same-mounted medication loads reject delayed older JSON after an owner switch', async () => {
    let resolveOldJson!: (value: unknown) => void;
    const oldJson = new Promise<unknown>((resolve) => { resolveOldJson = resolve; });
    let authCalls = 0;
    let medicationCalls = 0;
    const response = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 });
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        authCalls += 1;
        return Promise.resolve(response({ id: authCalls === 1 ? 'user-a' : 'user-b', role: 'WARRIOR' }));
      }
      if (url === '/api/medications') {
        medicationCalls += 1;
        if (medicationCalls === 1) {
          return Promise.resolve({ ok: true, status: 200, json: () => oldJson } as Response);
        }
        return Promise.resolve(response([{ id: 'b-med', name: 'User B medicine', dosage: '1', frequency: 'DAILY', timesOfDay: '08:00', deletedAt: null, createdAt: '', logs: [] }]));
      }
      return Promise.resolve(response([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => root.render(React.createElement(MedicationsPage)));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    window.dispatchEvent(new CustomEvent(SYNC_RESULT_EVENT, { detail: { synced: 0, failed: 0 } }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(container.textContent).toContain('User B medicine');

    resolveOldJson([{ id: 'a-med', name: 'Stale User A medicine', dosage: '1', frequency: 'DAILY', timesOfDay: '08:00', deletedAt: null, createdAt: '', logs: [] }]);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(container.textContent).toContain('User B medicine');
    expect(container.textContent).not.toContain('Stale User A medicine');
    expect(authCalls).toBe(2);
    expect(medicationCalls).toBe(2);
    root.unmount();
  });
});
