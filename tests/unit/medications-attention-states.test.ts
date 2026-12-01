import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

import MedicationsPage from '@/app/dashboard/medications/page';
import { getDB } from '@/lib/offline/db';
import { getPendingHealthLogs, savePendingHealthLog } from '@/lib/offline/healthLogs';
import { syncPendingLogs } from '@/lib/offline/sync';

vi.mock('@/lib/db', () => ({
  prisma: {},
}));

vi.mock('@/lib/auth/session', () => ({
  getSession: vi.fn(),
  clearSession: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/medications',
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function waitForCondition(predicate: () => boolean, maxSteps = 200): Promise<void> {
  for (let i = 0; i < maxSteps; i += 1) {
    if (predicate()) return;
    if (vi.isFakeTimers()) {
      await vi.advanceTimersByTimeAsync(10);
    } else {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  throw new Error('Timed out waiting for condition');
}

async function waitForText(container: HTMLElement, text: string): Promise<void> {
  try {
    await waitForCondition(() => Boolean(container.textContent?.includes(text)));
  } catch {
    throw new Error(`Expected "${text}" in container, got: ${container.textContent}`);
  }
}

function buildMedication(id = 'med-1', name = 'Hydroxyurea', time = '08:00', logs: unknown[] = []) {
  return {
    id,
    name,
    dosage: '500 mg',
    frequency: 'DAILY',
    timesOfDay: time,
    deletedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    logs,
  };
}

describe('Medication Attention States, Outcomes & Owner Isolation (Task B)', () => {
  let container: HTMLDivElement;
  let roots: Root[];

  function mountMedications(): Root {
    const root = createRoot(container);
    roots.push(root);
    act(() => {
      root.render(React.createElement(MedicationsPage));
    });
    return root;
  }

  function unmountMedications(root: Root): void {
    act(() => root.unmount());
    roots = roots.filter((r) => r !== root);
  }

  beforeEach(async () => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    const db = await getDB();
    if (db) await db.clear('syncQueue');
    roots = [];
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    for (const root of [...roots]) {
      act(() => root.unmount());
    }
    roots = [];
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (container.parentNode) container.parentNode.removeChild(container);
  });

  it('distinguishes Synced vs Pending sync vs Needs attention across reloads and never erases records on message dismissal', async () => {
    const medSynced = buildMedication('med-synced', 'Folic Acid', '07:00', [
      {
        id: 'srv-log-1',
        medicationId: 'med-synced',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: `${new Date().toISOString().slice(0, 10)}T07:05:00.000Z`,
      },
    ]);
    const medPending = buildMedication('med-pending', 'Penicillin VK', '08:00');
    const medFail = buildMedication('med-fail', 'Hydroxyurea', '09:00');

    await savePendingHealthLog(
      'MEDICATION_LOG',
      { medicationId: 'med-pending', status: 'TAKEN', scheduledTime: '08:00', loggedAt: new Date().toISOString() },
      'warrior-1',
    );

    let postCount = 0;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: 'warrior-1', role: 'WARRIOR' }), { status: 200 }));
      }
      if (url === '/api/medications') {
        return Promise.resolve(new Response(JSON.stringify([medSynced, medPending, medFail]), { status: 200 }));
      }
      if (url === '/api/medications/med-fail/log' && init?.method === 'POST') {
        postCount += 1;
        if (postCount === 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ code: 'VALIDATION_ERROR', message: 'Rejected' }), { status: 422 }),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              id: 'srv-log-recovered',
              medicationId: 'med-fail',
              status: 'TAKEN',
              needsReview: false,
              loggedAt: new Date().toISOString(),
            }),
            { status: 201 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const root1 = mountMedications();
    await waitForText(container, '✓ Taken · Synced');
    expect(container.textContent).toContain('Pending sync');

    // Trigger permanent 422 failure on Hydroxyurea
    const takeFailBtn = container.querySelector(
      'button[aria-label="Mark Hydroxyurea at 09:00 as taken"]',
    ) as HTMLButtonElement;
    act(() => {
      takeFailBtn.click();
    });

    await waitForText(container, 'Needs attention');
    expect(container.textContent).toContain('Action required:');
    // Must not falsely show "Pending sync" for the rejected Hydroxyurea dose
    const badges = Array.from(container.querySelectorAll('.dose-status-badge')).map((b) => b.textContent);
    expect(badges).toContain('Needs attention');
    expect(badges).toContain('✓ Taken · Synced');
    expect(badges).toContain('Pending sync');

    // Dismissing status/attention banners must NEVER erase unsynced IndexedDB records
    const dismissStatusBtn = container.querySelector('button[aria-label="Dismiss status message"]') as HTMLButtonElement;
    const dismissAttentionBtn = container.querySelector(
      'button[aria-label="Dismiss attention notice"]',
    ) as HTMLButtonElement;
    act(() => {
      dismissStatusBtn.click();
      dismissAttentionBtn.click();
    });
    const storedBeforeReload = await getPendingHealthLogs('warrior-1');
    expect(storedBeforeReload).toHaveLength(2);
    expect(storedBeforeReload.find((e) => e.payload.medicationId === 'med-fail')?.needsAttention).toBe(true);
    expect(container.textContent).toContain('Needs attention');

    // Reload: Needs attention survives reload
    unmountMedications(root1);
    const root2 = mountMedications();
    await waitForText(container, 'Needs attention');

    // Retry sync recovers cleanly using the same clientLogId
    const retryBtn = container.querySelector(
      'button[aria-label="Retry syncing Hydroxyurea at 09:00"]',
    ) as HTMLButtonElement;
    act(() => {
      retryBtn.click();
    });
    await waitForText(container, 'Dose log synchronized with the server.');
    const remaining = await getPendingHealthLogs('warrior-1');
    expect(remaining.some((e) => e.payload.medicationId === 'med-fail')).toBe(false);
    unmountMedications(root2);
  });

  it('surfaces permanent failure detected by background syncPendingLogs via SYNC_RESULT_EVENT', async () => {
    const med = buildMedication('med-bg', 'Hydroxyurea', '08:00');
    await savePendingHealthLog(
      'MEDICATION_LOG',
      { medicationId: 'med-bg', status: 'TAKEN', scheduledTime: '08:00', loggedAt: '2026-12-01T08:00:00.000Z' },
      'warrior-1',
    );

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: 'warrior-1', role: 'WARRIOR' }), { status: 200 }));
      }
      if (url === '/api/medications') {
        return Promise.resolve(new Response(JSON.stringify([med]), { status: 200 }));
      }
      if (url === '/api/medications/med-bg/log' && init?.method === 'POST') {
        return Promise.resolve(new Response(JSON.stringify({ code: 'ID_CONFLICT' }), { status: 409 }));
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    mountMedications();
    await waitForText(container, 'Pending sync');

    await act(async () => {
      await syncPendingLogs('warrior-1');
    });

    await waitForText(container, 'Needs attention');
    expect(container.textContent).toContain('ID conflict detected on server (HTTP 409)');
  });

  it('surfaces Outcome unconfirmed when handleLogDose times out without erasing the local entry', async () => {
    const med = buildMedication('med-timeout', 'Hydroxyurea', '08:00');
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: 'warrior-1', role: 'WARRIOR' }), { status: 200 }));
      }
      if (url === '/api/medications') {
        return Promise.resolve(new Response(JSON.stringify([med]), { status: 200 }));
      }
      if (url === '/api/medications/med-timeout/log' && init?.method === 'POST') {
        return new Promise<Response>(() => {});
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    mountMedications();
    await waitForText(container, 'Hydroxyurea');
    await waitForCondition(() => fetchMock.mock.calls.length >= 4);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const takeBtn = container.querySelector(
      'button[aria-label="Mark Hydroxyurea at 08:00 as taken"]',
    ) as HTMLButtonElement;
    act(() => {
      takeBtn.click();
    });
    await waitForText(container, 'Pending sync');
    const beforeTimeout = await getPendingHealthLogs('warrior-1');
    expect(beforeTimeout).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(8050);
    vi.useRealTimers();

    await waitForText(container, 'Outcome unconfirmed');
    const afterTimeout = await getPendingHealthLogs('warrior-1');
    expect(afterTimeout).toHaveLength(1);
    expect(afterTimeout[0].id).toBe(beforeTimeout[0].id);
    expect(afterTimeout[0].unknownOutcome).toBe(true);
  });

  it('isolates attention-needed medication records strictly by authenticated owner', async () => {
    const entryA = await savePendingHealthLog(
      'MEDICATION_LOG',
      { medicationId: 'med-shared-slot', status: 'TAKEN', scheduledTime: '08:00', loggedAt: '2026-12-01T08:00:00.000Z' },
      'warrior-a',
    );
    const db = await getDB();
    if (db) {
      await db.put('syncQueue', { ...entryA, needsAttention: true } as typeof entryA);
    }

    const medB = buildMedication('med-shared-slot', 'Folic Acid', '08:00');
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: 'warrior-b', role: 'WARRIOR' }), { status: 200 }));
      }
      if (url === '/api/medications') {
        return Promise.resolve(new Response(JSON.stringify([medB]), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    mountMedications();
    await waitForText(container, 'Folic Acid');

    expect(container.textContent).not.toContain('Needs attention');
    expect(container.textContent).not.toContain('Pending sync');
    expect(await getPendingHealthLogs('warrior-a')).toHaveLength(1);
  });
});
