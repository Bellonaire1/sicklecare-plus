import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import LogPage from '@/app/dashboard/log/page';
import { POST as crisisPostHandler } from '@/app/api/crisis-logs/route';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth/session';

const savePendingHealthLogMock = vi.hoisted(() => vi.fn());
const getPendingHealthLogsMock = vi.hoisted(() => vi.fn());
const removePendingHealthLogMock = vi.hoisted(() => vi.fn());
const markEntryAttentionMock = vi.hoisted(() => vi.fn());
const dismissPendingHealthLogMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/db', () => ({
  prisma: {
    crisisLog: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock('@/lib/auth/session', () => ({
  getSession: vi.fn(),
}));

vi.mock('@/lib/offline/healthLogs', () => ({
  savePendingHealthLog: savePendingHealthLogMock,
  getPendingHealthLogs: getPendingHealthLogsMock,
  removePendingHealthLog: removePendingHealthLogMock,
  markEntryAttention: markEntryAttentionMock,
  dismissPendingHealthLog: dismissPendingHealthLogMock,
  setActiveUserId: vi.fn(),
  HealthLogType: {},
}));

vi.mock('@/lib/offline/sync', () => ({
  claimPendingSync: vi.fn(),
  releasePendingSync: vi.fn(),
  SYNC_RESULT_EVENT: 'sicklecare:test-sync',
}));

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

// Enable React act environment for jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function selectPainRegion(container: HTMLDivElement, label: string): void {
  const region = container.querySelector(`[aria-label="${label}, not selected"]`) as SVGGElement;
  region?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

describe('Crisis Log API — Severity Derivation (PRD Section 54)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const pending = { id: 'pending-crisis-1', type: 'CRISIS_LOG', ownerId: 'warrior-1', payload: {}, timestamp: 1 };
    savePendingHealthLogMock.mockResolvedValue(pending);
    getPendingHealthLogsMock.mockResolvedValue([pending]);
    removePendingHealthLogMock.mockResolvedValue(undefined);
  });

  it('maps painScore strictly per PRD Section 54: 1-3 MILD, 4-6 MODERATE, 7-10 SEVERE', async () => {
    vi.mocked(getSession).mockResolvedValue({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const testScores = [
      { score: 2, expectedSeverity: 'MILD' },
      { score: 5, expectedSeverity: 'MODERATE' },
      { score: 7, expectedSeverity: 'SEVERE' },
      { score: 8, expectedSeverity: 'SEVERE' },
      { score: 10, expectedSeverity: 'SEVERE' },
    ];

    for (const testCase of testScores) {
      vi.mocked(prisma.crisisLog.create).mockResolvedValueOnce({
        id: `crisis-${testCase.score}`,
        warriorId: 'warrior-1',
        painScore: testCase.score,
        severity: testCase.expectedSeverity,
        bodyLocation: 'Lower Back',
        trigger: null,
        medicationTaken: false,
        clientLogId: null,
        correctsId: null,
        loggedAt: new Date(),
        syncedAt: null,
        createdAt: new Date(),
      });

      const req = new Request('http://localhost:3000/api/crisis-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          painScore: testCase.score,
          bodyLocation: 'Lower Back',
        }),
      });

      const res = await crisisPostHandler(req);
      expect(res.status).toBe(201);

      expect(prisma.crisisLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            painScore: testCase.score,
            severity: testCase.expectedSeverity,
          }),
        })
      );
    }
  });
});

describe('LogPage High Pain-Score Safety Prompt (PRD Section 23)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    const pending = { id: 'pending-crisis-1', type: 'CRISIS_LOG', ownerId: 'warrior-1', payload: {}, timestamp: 1 };
    savePendingHealthLogMock.mockResolvedValue(pending);
    getPendingHealthLogsMock.mockResolvedValue([pending]);
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    vi.clearAllTimers();
    document.body.removeChild(container);
  });

  function setupAuthMocks() {
    const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'warrior-1', role: 'WARRIOR' }),
        });
      }
      if (url === '/api/crisis-logs' && options?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'created-id', painScore: 8, bodyLocation: 'Chest' }),
        });
      }
      if (url === '/api/crisis-logs') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([]),
        });
      }
      if (url === '/api/symptom-logs' || url === '/api/hydration-logs') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve([]),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ id: 'created-id', painScore: 8, bodyLocation: 'Chest' }),
      });
    });
    global.fetch = fetchMock;
    return fetchMock;
  }

  async function renderLog(): Promise<{ root: ReturnType<typeof createRoot>; fetchMock: ReturnType<typeof vi.fn> }> {
    const fetchMock = setupAuthMocks();
    const root = createRoot(container);
    act(() => root.render(React.createElement(LogPage)));
    await new Promise((resolve) => setTimeout(resolve, 25));
    return { root, fetchMock };
  }

  function fillCrisisForm(score: string, location = 'Chest'): HTMLFormElement {
    const painRange = container.querySelector('#painScore') as HTMLInputElement;
    const other = container.querySelector('#otherPainLocation') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;
    const listControl = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === location) as HTMLButtonElement;
    act(() => {
      if (listControl) listControl.click();
      setInputValue(other, location === 'Chest' ? '' : location);
      setInputValue(painRange, score);
    });
    return form;
  }

  it('does NOT display high pain prompt when painScore is below 8', async () => {
    const { root } = await renderLog();
    const form = fillCrisisForm('6', 'Left arm');

    act(() => { (form.querySelector('button[type="submit"]') as HTMLButtonElement).click(); });
    await new Promise((resolve) => setTimeout(resolve, 25));

    // Alert prompt should NOT be present
    expect(container.querySelector('.high-pain-alert-box')).toBeNull();
    root.unmount();
  });

  it('displays non-automatic emergency assistance prompt when painScore is 8 or higher', async () => {
    const { root } = await renderLog();
    const form = fillCrisisForm('9');

    act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await new Promise((resolve) => setTimeout(resolve, 25));

    // Alert prompt MUST be present
    const alertBox = container.querySelector('.high-pain-alert-box') as HTMLDivElement;
    expect(alertBox).not.toBeNull();
    expect(alertBox.getAttribute('role')).toBe('alert');
    expect(alertBox.textContent).toContain('High Pain Severity Recorded (9/10)');
    expect(alertBox.textContent).toContain('Chest');
    expect(alertBox.textContent).toContain('You reported a high pain level of 9/10');
    expect(alertBox.textContent).toContain('prompt medical care or support managing this pain');
    expect(alertBox.textContent).not.toContain('indicates a severe crisis');

    // Offers two non-automatic actions
    const sosBtn = alertBox.querySelector('.high-pain-sos-btn') as HTMLButtonElement;
    const dismissBtn = alertBox.querySelector('.high-pain-dismiss-btn') as HTMLButtonElement;
    expect(sosBtn).not.toBeNull();
    expect(dismissBtn).not.toBeNull();
    root.unmount();
  });

  it('submits the actual crisis payload with multiple regions, Other, trigger, medication, and pain 1', async () => {
    const { root } = await renderLog();
    const form = container.querySelector('form') as HTMLFormElement;
    const painRange = container.querySelector('#painScore') as HTMLInputElement;
    const other = container.querySelector('#otherPainLocation') as HTMLInputElement;
    const trigger = container.querySelector('#trigger') as HTMLInputElement;
    const medication = container.querySelector('#medicationTaken') as HTMLInputElement;
    act(() => {
      selectPainRegion(container, 'Chest');
      setInputValue(painRange, '2');
      setInputValue(painRange, '1');
    });
    await new Promise((resolve) => setTimeout(resolve, 25));
    act(() => {
      selectPainRegion(container, 'Left leg');
      setInputValue(other, 'left ankle');
      setInputValue(trigger, 'Cold weather');
      medication.click();
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    act(() => { (form.querySelector('button[type="submit"]') as HTMLButtonElement).click(); });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const submittedPayload = savePendingHealthLogMock.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(submittedPayload).toMatchObject({
      painScore: 1,
      bodyLocation: 'Chest, Left Leg, Other: left ankle',
      trigger: 'Cold weather',
      medicationTaken: true,
    });
    expect(container.querySelector('#painScore')).not.toBeNull();
    root.unmount();
  });

  it('rejects an unset pain slider without sending a crisis request', async () => {
    const { root, fetchMock } = await renderLog();
    const form = container.querySelector('form') as HTMLFormElement;
    act(() => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Chest') as HTMLButtonElement).click();
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(container.textContent).toContain('Choose a pain level from 1 to 10');
    expect(fetchMock.mock.calls.filter(([url, options]) => url === '/api/crisis-logs' && options?.method === 'POST')).toHaveLength(0);
    root.unmount();
  });

  it('preserves every crisis field and shows failure when local persistence rejects', async () => {
    const { root, fetchMock } = await renderLog();
    savePendingHealthLogMock.mockRejectedValueOnce(new Error('IndexedDB unavailable'));
    const form = fillCrisisForm('8', 'Chest');
    const other = container.querySelector('#otherPainLocation') as HTMLInputElement;
    const trigger = container.querySelector('#trigger') as HTMLInputElement;
    const medication = container.querySelector('#medicationTaken') as HTMLInputElement;
    act(() => {
      setInputValue(other, 'left ankle');
      setInputValue(trigger, 'Stress');
      medication.click();
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect((container.querySelector('#painScore') as HTMLInputElement).value).toBe('8');
    expect((container.querySelector('#otherPainLocation') as HTMLInputElement).value).toBe('left ankle');
    expect((container.querySelector('#trigger') as HTMLInputElement).value).toBe('Stress');
    expect((container.querySelector('#medicationTaken') as HTMLInputElement).checked).toBe(true);
    expect(container.textContent).toContain('Could not save this log on your device');
    expect(container.textContent).not.toContain('Recorded successfully');
    expect(container.textContent).toContain('could not be recorded');
    expect(fetchMock.mock.calls.filter(([url, options]) => url === '/api/crisis-logs' && options?.method === 'POST')).toHaveLength(0);
    root.unmount();
  });

  it('shows queued when the server is unavailable after local persistence', async () => {
    const { root, fetchMock } = await renderLog();
    fetchMock.mockImplementation((url: string) => {
      if (url === '/api/crisis-logs' && fetchMock.mock.calls.length > 3) return Promise.reject(new Error('offline'));
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    const form = fillCrisisForm('8', 'Chest');
    act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(container.textContent).toContain('Queued: saved on this device');
    expect(container.textContent).not.toContain('Recorded successfully');
    expect(container.textContent).toContain('waiting to sync');
    expect(container.textContent).toContain('High Pain Severity (8/10)');
    root.unmount();
  });

  it('shows queued when a successful server response cannot be parsed and the local record remains', async () => {
    const { root, fetchMock } = await renderLog();
    fetchMock.mockImplementation((url: string) => {
      if (url === '/api/crisis-logs' && fetchMock.mock.calls.length > 3) {
        return Promise.resolve({ ok: true, json: () => Promise.reject(new Error('invalid JSON')) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    const form = fillCrisisForm('8', 'Chest');

    act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(container.textContent).toContain('Queued: saved on this device');
    expect(container.textContent).toContain('waiting to sync');
    expect(container.textContent).not.toContain('Recorded successfully');
    expect(removePendingHealthLogMock).not.toHaveBeenCalled();
    root.unmount();
  });

  it('shows queued when the server write succeeds but local cleanup fails and the record remains', async () => {
    const { root, fetchMock } = await renderLog();
    removePendingHealthLogMock.mockRejectedValueOnce(new Error('IndexedDB cleanup unavailable'));
    fetchMock.mockImplementation((url: string) => {
      if (url === '/api/crisis-logs' && fetchMock.mock.calls.length > 3) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'created-id', painScore: 8, bodyLocation: 'Chest' }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    const form = fillCrisisForm('8', 'Chest');

    act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(container.textContent).toContain('Queued: saved on this device');
    expect(container.textContent).toContain('waiting to sync');
    expect(container.textContent).not.toContain('Recorded successfully');
    expect(removePendingHealthLogMock).toHaveBeenCalledWith('pending-crisis-1');
    root.unmount();
  });

  it('dispatches sicklecare:open-sos when user clicks View Emergency Options', async () => {
    const { root } = await renderLog();

    const painRange = container.querySelector('#painScore') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    act(() => {
      selectPainRegion(container, 'Abdomen');
      setInputValue(painRange, '8');
    });
    await new Promise((resolve) => setTimeout(resolve, 25));

    act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await new Promise((resolve) => setTimeout(resolve, 25));

    const alertBox = container.querySelector('.high-pain-alert-box') as HTMLDivElement;
    expect(alertBox).not.toBeNull();

    const openSosSpy = vi.fn();
    window.addEventListener('sicklecare:open-sos', openSosSpy);

    const sosBtn = alertBox.querySelector('.high-pain-sos-btn') as HTMLButtonElement;
    act(() => { sosBtn.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(openSosSpy).toHaveBeenCalledTimes(1);
    // Alert prompt is dismissed after user selects option
    expect(container.querySelector('.high-pain-alert-box')).toBeNull();

    window.removeEventListener('sicklecare:open-sos', openSosSpy);
    root.unmount();
  });

  it('dismisses high pain prompt when user clicks Dismiss / I am okay without calling emergency event', async () => {
    const { root } = await renderLog();

    const painRange = container.querySelector('#painScore') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    act(() => {
      selectPainRegion(container, 'Chest');
      setInputValue(painRange, '10');
    });
    await new Promise((resolve) => setTimeout(resolve, 25));

    act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await new Promise((resolve) => setTimeout(resolve, 25));

    const alertBox = container.querySelector('.high-pain-alert-box') as HTMLDivElement;
    expect(alertBox).not.toBeNull();

    const openSosSpy = vi.fn();
    window.addEventListener('sicklecare:open-sos', openSosSpy);

    const dismissBtn = alertBox.querySelector('.high-pain-dismiss-btn') as HTMLButtonElement;
    act(() => { dismissBtn.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await new Promise((resolve) => setTimeout(resolve, 10));

    // Prompt is dismissed
    expect(container.querySelector('.high-pain-alert-box')).toBeNull();
    // SOS was NOT called
    expect(openSosSpy).not.toHaveBeenCalled();

    window.removeEventListener('sicklecare:open-sos', openSosSpy);
    root.unmount();
  });
});
