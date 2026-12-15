import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

import SosButton, { SOS_CONTACTS_TIMEOUT_MS } from '@/components/SosButton';
import { getDB } from '@/lib/offline/db';
import { setActiveUserId } from '@/lib/offline/healthLogs';
import { saveLocalMedicalId, setOfflineMedicalIdOptIn } from '@/lib/offline/medicalId';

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

describe('SosButton Reliability, Ownership & Focus Containment (Task A)', () => {
  let container: HTMLDivElement;
  let roots: Root[];

  function mountSos(verifiedUserId?: string): { root: Root; backgroundBtn: HTMLButtonElement } {
    const backgroundBtn = document.createElement('button');
    backgroundBtn.textContent = 'Background Button';
    container.appendChild(backgroundBtn);

    const host = document.createElement('div');
    container.appendChild(host);
    const root = createRoot(host);
    roots.push(root);
    act(() => {
      root.render(React.createElement(SosButton, verifiedUserId ? { verifiedUserId } : {}));
    });
    return { root, backgroundBtn };
  }

  beforeEach(async () => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    const db = await getDB();
    if (db) await db.clear('medicalId');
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

  it('bounds stalled emergency-contact fetches with AbortController timeout and keeps Call 112 accessible', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let capturedSignal: AbortSignal | null | undefined;
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal;
      return new Promise<Response>(() => {});
    });
    vi.stubGlobal('fetch', fetchMock);

    mountSos('warrior-1');
    const trigger = container.querySelector('.sos-button') as HTMLButtonElement;
    act(() => {
      trigger.click();
    });

    // Call 112 is immediately rendered and focused while contacts are loading
    const call112 = container.querySelector('a[href="tel:112"]') as HTMLAnchorElement;
    expect(call112).not.toBeNull();
    expect(document.activeElement).toBe(call112);

    await vi.advanceTimersByTimeAsync(SOS_CONTACTS_TIMEOUT_MS + 10);
    vi.useRealTimers();

    await waitForText(container, 'Could not load your saved emergency contacts right now.');
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(capturedSignal?.aborted).toBe(true);
    expect(container.textContent).not.toContain('No emergency contacts have been added yet');
    expect(container.querySelector('a[href="tel:112"]')).not.toBeNull();
  });

  it('distinguishes truly empty 200 [] from HTTP 500 or offline uncached failures', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 'SERVER_ERROR' }), { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    mountSos('warrior-1');
    const trigger = container.querySelector('.sos-button') as HTMLButtonElement;
    act(() => {
      trigger.click();
    });

    await waitForText(container, 'Could not load your saved emergency contacts right now.');
    expect(container.textContent).not.toContain('No emergency contacts have been added yet.');

    // Clicking Retry now succeeds with empty list -> truly empty state shown
    const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry loading contacts'),
    ) as HTMLButtonElement;
    expect(retryBtn).toBeDefined();
    act(() => {
      retryBtn.click();
    });

    await waitForText(container, 'No emergency contacts have been added yet.');
  });

  it('shows cached contacts offline only when owner identity is verified and opted in', async () => {
    setActiveUserId('warrior-a');
    setOfflineMedicalIdOptIn('warrior-a', true);
    await saveLocalMedicalId({
      warriorId: 'warrior-a',
      allergies: 'None',
      emergencyContacts: [{ name: 'Amina Bello', phone: '+2348012345678', relation: 'Sister' }],
    });

    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });

    // Matching verifiedUserId -> cached contacts shown
    mountSos('warrior-a');
    const trigger = container.querySelector('.sos-button') as HTMLButtonElement;
    act(() => {
      trigger.click();
    });
    await waitForText(container, 'Amina Bello');
    expect(container.textContent).toContain('Offline mode: showing contacts cached on this device.');

    // Cross-account mismatch (session says warrior-b while local active user is warrior-a) -> MUST NOT expose A's cache
    for (const root of [...roots]) {
      act(() => root.unmount());
    }
    roots = [];
    container.innerHTML = '';

    mountSos('warrior-b');
    const triggerB = container.querySelector('.sos-button') as HTMLButtonElement;
    act(() => {
      triggerB.click();
    });
    await waitForText(
      container,
      'Offline emergency contacts are unavailable until your identity is verified while online.',
    );
    expect(container.textContent).not.toContain('Amina Bello');
  });

  it('clears prior contacts and refuses to expose cached contacts on HTTP 401', async () => {
    setActiveUserId('warrior-1');
    setOfflineMedicalIdOptIn('warrior-1', true);
    await saveLocalMedicalId({
      warriorId: 'warrior-1',
      allergies: 'None',
      emergencyContacts: [{ name: 'Cached Private Contact', phone: '+2348090000001', relation: 'Mother' }],
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ id: 'c1', name: 'Online Contact', phone: '+2348010000002', relation: 'Father' }]),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 'UNAUTHENTICATED' }), { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    mountSos('warrior-1');
    const trigger = container.querySelector('.sos-button') as HTMLButtonElement;

    // 1. Authorized open loads Online Contact
    act(() => {
      trigger.click();
    });
    await waitForText(container, 'Online Contact');
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    // 2. Session expires (401) -> clears prior Online Contact and hides cached contacts
    act(() => {
      trigger.click();
    });
    await waitForText(container, 'Your session has expired. Sign in to view your online contacts.');
    expect(container.textContent).not.toContain('Online Contact');
    expect(container.textContent).not.toContain('Cached Private Contact');
    expect(container.querySelector('a[href="tel:112"]')).not.toBeNull();

    // 3. Even if connectivity drops right after 401, cached contacts remain withheld
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    act(() => {
      trigger.click();
    });
    await waitForText(container, 'Your session has expired. Sign in to view your online contacts.');
    expect(container.textContent).not.toContain('Cached Private Contact');
  });

  it('withholds cached emergency contacts after a forbidden response', async () => {
    setActiveUserId('warrior-1');
    setOfflineMedicalIdOptIn('warrior-1', true);
    await saveLocalMedicalId({
      warriorId: 'warrior-1',
      allergies: 'None',
      emergencyContacts: [{ name: 'Private Contact', phone: '+2348090000001', relation: 'Mother' }],
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    mountSos('warrior-1');
    act(() => { (container.querySelector('.sos-button') as HTMLButtonElement).click(); });
    await waitForText(container, 'Your session has expired. Sign in to view your online contacts.');
    expect(container.textContent).not.toContain('Private Contact');
    expect(container.querySelector('a[href="tel:112"]')).not.toBeNull();
  });

  it('contains Tab / Shift+Tab / focusin inside the open SOS dialog, preserves Escape, and restores focus', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const { backgroundBtn } = mountSos('warrior-1');
    const trigger = container.querySelector('.sos-button') as HTMLButtonElement;
    trigger.focus();

    act(() => {
      trigger.click();
    });
    await waitForText(container, 'No emergency contacts have been added yet.');

    const modal = container.querySelector('.sos-modal') as HTMLDivElement;
    const closeIconBtn = modal.querySelector('.sos-modal-close-btn') as HTMLButtonElement;
    const dismissBtn = modal.querySelector('.sos-close-btn') as HTMLButtonElement;
    const call112 = modal.querySelector('a[href="tel:112"]') as HTMLAnchorElement;
    expect(document.activeElement).toBe(call112);

    // Tab from last focusable wraps to first focusable inside dialog
    dismissBtn.focus();
    expect(document.activeElement).toBe(dismissBtn);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(closeIconBtn);

    // Shift+Tab from first focusable wraps to last focusable inside dialog
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(dismissBtn);

    // Background focus attempt is pulled back inside the dialog
    act(() => {
      backgroundBtn.focus();
    });
    expect(modal.contains(document.activeElement)).toBe(true);

    // Escape closes dialog and restores focus to SOS trigger
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('.sos-modal')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
