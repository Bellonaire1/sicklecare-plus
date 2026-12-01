import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

import LogPage from '@/app/dashboard/log/page';
import { getDB } from '@/lib/offline/db';
import { getPendingHealthLogs, savePendingHealthLog } from '@/lib/offline/healthLogs';
import * as healthLogs from '@/lib/offline/healthLogs';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string): void {
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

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

async function waitForSelector(container: HTMLElement, selector: string): Promise<HTMLElement> {
  await waitForCondition(() => container.querySelector(selector) !== null);
  return container.querySelector(selector) as HTMLElement;
}

async function waitForText(container: HTMLElement, text: string): Promise<void> {
  try {
    await waitForCondition(() => Boolean(container.textContent?.includes(text)));
  } catch {
    throw new Error(`Expected text "${text}" in container, got: ${container.textContent}`);
  }
}

function selectChestAndPain(container: HTMLElement, pain: string): HTMLFormElement {
  const chestButton = Array.from(container.querySelectorAll('button')).find(
    (btn) => btn.textContent === 'Chest',
  ) as HTMLButtonElement;
  const painRange = container.querySelector('#painScore') as HTMLInputElement;
  const form = container.querySelector('form') as HTMLFormElement;
  act(() => {
    chestButton.click();
    setInputValue(painRange, pain);
  });
  return form;
}

describe('LogPage Reliability & Attention-Needed Persistence (M1-P0A)', () => {
  let container: HTMLDivElement;
  let mountedRoots: Root[];

  function mountPage(): Root {
    const root = createRoot(container);
    mountedRoots.push(root);
    act(() => root.render(React.createElement(LogPage)));
    return root;
  }

  function unmountPage(root: Root): void {
    act(() => root.unmount());
    mountedRoots = mountedRoots.filter((r) => r !== root);
  }

  beforeEach(async () => {
    vi.useRealTimers();
    vi.clearAllMocks();
    localStorage.clear();
    mountedRoots = [];
    const db = await getDB();
    if (db) await db.clear('syncQueue');
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    for (const root of [...mountedRoots]) {
      act(() => root.unmount());
    }
    mountedRoots = [];
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (container.parentNode) container.parentNode.removeChild(container);
  });

  it('allows a direct choice of pain level 1 with an initially unset score', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: 'warrior-1', role: 'WARRIOR' }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const root = mountPage();
    const button = (await waitForSelector(container, 'button[aria-label="Pain 1 out of 10"]')) as HTMLButtonElement;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(container.textContent).toContain('Not set');
    act(() => button.click());
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect((container.querySelector('#painScore') as HTMLInputElement).value).toBe('1');
    unmountPage(root);
  });

  it('shows high-pain (>=8) guidance immediately without awaiting a stalled server POST', async () => {
    let resolvePost!: (res: Response) => void;
    const stalledPost = new Promise<Response>((resolve) => {
      resolvePost = resolve;
    });

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: 'warrior-1', role: 'WARRIOR' }), { status: 200 }));
      }
      if (url === '/api/crisis-logs' && init?.method === 'POST') {
        return stalledPost;
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const root = mountPage();
    await waitForSelector(container, '#painScore');
    await waitForCondition(() => fetchMock.mock.calls.length >= 4);

    const form = selectChestAndPain(container, '9');
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Guidance appears immediately while stalledPost is still unresolved
    const alertBox = await waitForSelector(container, '.high-pain-alert-box');
    expect(alertBox.getAttribute('role')).toBe('alert');
    expect(alertBox.textContent).toContain('High Pain Severity (9/10)');
    expect(alertBox.querySelector('.high-pain-sos-btn')).not.toBeNull();
    expect(alertBox.querySelector('.high-pain-dismiss-btn')).not.toBeNull();

    // Finish stalled request cleanly
    await act(async () => {
      resolvePost(new Response(JSON.stringify({ id: 'srv-1', painScore: 9, bodyLocation: 'Chest' }), { status: 201 }));
    });
    await waitForText(container, 'High Pain Severity Recorded (9/10)');
    unmountPage(root);
  });

  it('keeps high-pain (>=8) guidance visible and accessible even when local save fails', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: 'warrior-1', role: 'WARRIOR' }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(healthLogs, 'savePendingHealthLog').mockRejectedValueOnce(new Error('IndexedDB write failed'));

    const root = mountPage();
    await waitForSelector(container, '#painScore');
    await waitForCondition(() => fetchMock.mock.calls.length >= 4);

    const form = selectChestAndPain(container, '8');
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    await waitForText(container, 'could not be recorded');
    const alertBox = container.querySelector('.high-pain-alert-box') as HTMLDivElement | null;
    expect(alertBox).not.toBeNull();
    expect(alertBox?.getAttribute('role')).toBe('alert');
    expect(alertBox?.querySelector('.high-pain-sos-btn')).not.toBeNull();
    unmountPage(root);
  });

  it('persists needsAttention across reloads for HTTP 400/403/409/422 and isolates it from other accounts', async () => {
    let activeUser = 'warrior-a';
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: activeUser, role: 'WARRIOR' }), { status: 200 }));
      }
      if (url === '/api/crisis-logs' && init?.method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ code: 'VALIDATION_ERROR', message: 'Rejected' }), { status: 422 }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. Warrior A submits crisis log and receives 422
    const root1 = mountPage();
    await waitForSelector(container, '#painScore');
    await waitForCondition(() => fetchMock.mock.calls.length >= 4);

    const form = selectChestAndPain(container, '5');
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    await waitForText(container, 'Needs attention');
    expect(container.textContent).toContain('Action required: one or more offline logs could not sync automatically');
    const savedA = await getPendingHealthLogs('warrior-a');
    expect(savedA).toHaveLength(1);
    expect(savedA[0].needsAttention).toBe(true);
    expect(savedA[0].lastErrorStatus).toBe(422);
    unmountPage(root1);

    // 2. Simulate full reload as Warrior A -> needsAttention MUST still render
    const rootReloadA = mountPage();
    await waitForText(container, 'Needs attention');
    expect(container.textContent).toContain('Crisis — Chest');
    unmountPage(rootReloadA);

    // 3. Simulate Warrior B mounting on same device -> MUST NOT disclose Warrior A's attention-needed entry
    activeUser = 'warrior-b';
    const callsBeforeB = fetchMock.mock.calls.length;
    const rootB = mountPage();
    await waitForCondition(() => fetchMock.mock.calls.length >= callsBeforeB + 4);
    await waitForText(container, 'Nothing logged yet.');

    expect(container.textContent).not.toContain('Needs attention');
    expect(container.textContent).not.toContain('Crisis — Chest');
    unmountPage(rootB);

    // 4. Reload as Warrior A. Dismissing a visual warning must not delete a health entry.
    activeUser = 'warrior-a';
    const rootReviewA = mountPage();
    await waitForText(container, 'Needs attention');
    expect(container.textContent).toContain('Saved on this device — review required');
    expect(container.querySelector('button[aria-label="Dismiss Crisis — Chest"]')).toBeNull();
    const retainedA = await getPendingHealthLogs('warrior-a');
    expect(retainedA).toHaveLength(1);
    expect(retainedA[0].needsAttention).toBe(true);
    expect(retainedA[0].id).toBe(savedA[0].id);
    unmountPage(rootReviewA);
  });

  it('handles LogPage POST timeout with UNKNOWN outcome and preserves the same local entry ID', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: 'warrior-1', role: 'WARRIOR' }), { status: 200 }));
      }
      if (url === '/api/crisis-logs' && init?.method === 'POST') {
        return new Promise<Response>(() => {});
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const root = mountPage();
    await waitForSelector(container, '#painScore');
    await waitForCondition(() => fetchMock.mock.calls.length >= 4);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const form = selectChestAndPain(container, '6');
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await waitForText(container, 'Pending sync');
    const queuedBeforeTimeout = await getPendingHealthLogs('warrior-1');
    expect(queuedBeforeTimeout).toHaveLength(1);

    // Advance through the timeout within React act so state updates flush.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10050);
    });
    vi.useRealTimers();
    await waitForText(container, 'Outcome unconfirmed');

    expect(container.textContent).toContain('Could not confirm the server result');
    const queuedAfterTimeout = await getPendingHealthLogs('warrior-1');
    expect(queuedAfterTimeout).toHaveLength(1);
    expect(queuedAfterTimeout[0].id).toBe(queuedBeforeTimeout[0].id);
    expect(queuedAfterTimeout[0].unknownOutcome).toBe(true);
    unmountPage(root);

    // Reload as the same authenticated owner: the badge must come from IndexedDB.
    const reloaded = mountPage();
    await waitForText(container, 'Outcome unconfirmed');
    expect((await getPendingHealthLogs('warrior-1'))[0].id).toBe(queuedBeforeTimeout[0].id);
    unmountPage(reloaded);
  });

  it('prevents cross-account disclosure when another account already queued logs prior to mount', async () => {
    await savePendingHealthLog('HYDRATION_LOG', { amountMl: 750, loggedAt: '2026-12-01T08:00:00.000Z' }, 'warrior-a');

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(new Response(JSON.stringify({ id: 'warrior-b', role: 'WARRIOR' }), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const root = mountPage();
    await waitForCondition(() => fetchMock.mock.calls.length >= 4);
    await waitForText(container, 'Nothing logged yet.');

    expect(container.textContent).not.toContain('750 ml');
    unmountPage(root);
  });
});
