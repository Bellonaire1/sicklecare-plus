import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import MedicationsPage from '@/app/dashboard/medications/page';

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

describe('Medications Background Reminder UI State Transitions (Prompt 03BC)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (container.parentNode) {
      document.body.removeChild(container);
    }
    vi.unstubAllGlobals();
  });

  it('shows checking status during initial load and never prematurely displays foreground alerts', async () => {
    // Hang VAPID fetch to simulate in-flight check
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      if (url === '/api/medications') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ medications: [] }) });
      }
      if (url === '/api/notifications/vapid-public-key') {
        return new Promise(() => {}); // never resolves
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    // Mock PushManager and ServiceWorker
    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { ready: new Promise(() => {}) },
      configurable: true,
    });
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'default', requestPermission: vi.fn() },
      configurable: true,
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    expect(container.textContent).toContain('Checking reminder settings...');
    expect(container.textContent).not.toContain('Enable Foreground Browser Alerts');
    expect(container.textContent).not.toContain('Background Reminders Active');
  });

  it('renders Enable Background Reminders button when Web Push is supported and server is configured', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      if (url === '/api/medications') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ medications: [] }) });
      }
      if (url === '/api/notifications/vapid-public-key') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ configured: true, publicKey: 'BEl1234567890abcdef' }),
        });
      }
      if (url === '/api/notifications/preferences') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ enabled: false, timezone: 'Africa/Lagos' }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve({
          pushManager: {
            getSubscription: vi.fn().mockResolvedValue(null),
          },
        }),
      },
      configurable: true,
    });
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'default', requestPermission: vi.fn() },
      configurable: true,
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    expect(container.textContent).toContain('Enable Background Reminders');
    expect(container.textContent).toContain('Background Reminders Off');
    expect(container.textContent).not.toContain('Enable Foreground Browser Alerts');
    expect(container.textContent).not.toContain('Background Reminders Active');
  });

  it('renders Blocked indicator and disables enable button when Notification permission is denied', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      if (url === '/api/medications') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ medications: [] }) });
      }
      if (url === '/api/notifications/vapid-public-key') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ configured: true, publicKey: 'BEl1234567890abcdef' }),
        });
      }
      if (url === '/api/notifications/preferences') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ enabled: false, timezone: 'Africa/Lagos' }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve({
          pushManager: { getSubscription: vi.fn().mockResolvedValue(null) },
        }),
      },
      configurable: true,
    });
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'denied', requestPermission: vi.fn() },
      configurable: true,
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    expect(container.textContent).toContain('Notifications Blocked in Browser');
    expect(container.textContent).toContain('allow notifications in your browser or Android app settings');
    const enableBtn = container.querySelector('button[aria-label="Enable Background Medication Reminders"]') as HTMLButtonElement;
    expect(enableBtn).toBeDefined();
    expect(enableBtn?.disabled).toBe(true);
  });

  it('keeps the initial permission state deterministic when Notification is unavailable', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const hadNotification = 'Notification' in window;
    const originalNotification = window.Notification;
    Reflect.deleteProperty(window, 'Notification');

    try {
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(MedicationsPage));
      });

      expect(container.textContent).not.toContain('Notifications Blocked in Browser');
      expect(container.textContent).not.toContain('Enable In-App Alerts');
      expect(container.querySelector('button[aria-label="Enable Background Medication Reminders"]')).toBeNull();
      root.unmount();
    } finally {
      if (hadNotification) {
        Object.defineProperty(window, 'Notification', {
          value: originalNotification,
          configurable: true,
        });
      }
    }
  });

  it.each([
    { label: 'denied', permission: 'denied' },
    { label: 'default', permission: 'default' },
    { label: 'unavailable', permission: null },
  ])('hydrates without mismatch when Notification is $label', async ({ permission }) => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const hadNotification = 'Notification' in window;
    const originalNotification = window.Notification;
    if (permission === null) {
      Reflect.deleteProperty(window, 'Notification');
    } else {
      Object.defineProperty(window, 'Notification', {
        value: { permission, requestPermission: vi.fn() },
        configurable: true,
      });
    }

    const hydrationErrors: unknown[][] = [];
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      hydrationErrors.push(args);
    });

    try {
      const serverMarkup = renderToString(React.createElement(MedicationsPage));
      container.innerHTML = serverMarkup;

      let root: ReturnType<typeof hydrateRoot> | undefined;
      await act(async () => {
        root = hydrateRoot(container, React.createElement(MedicationsPage));
      });

      expect(hydrationErrors).toEqual([]);
      expect(container.innerHTML).toContain('Reminder delivery settings');
      if (permission === 'denied') {
        expect(container.textContent).toContain('Notifications Blocked in Browser');
      } else if (permission === 'default') {
        expect(container.textContent).toContain('Enable In-App Alerts');
      } else {
        expect(container.textContent).not.toContain('Notifications Blocked in Browser');
        expect(container.textContent).not.toContain('Enable In-App Alerts');
      }

      root?.unmount();
    } finally {
      consoleErrorSpy.mockRestore();
      if (hadNotification) {
        Object.defineProperty(window, 'Notification', {
          value: originalNotification,
          configurable: true,
        });
      }
    }
  });

  it('never claims reminders active when subscription exists but preference is false', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      if (url === '/api/medications') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ medications: [] }) });
      }
      if (url === '/api/notifications/vapid-public-key') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ configured: true, publicKey: 'BEl1234567890abcdef' }),
        });
      }
      if (url === '/api/notifications/preferences') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ enabled: false, timezone: 'Africa/Lagos' }), // DISABLED
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve({
          pushManager: { getSubscription: vi.fn().mockResolvedValue({ endpoint: 'https://push.example.com' }) }, // Subscribed in browser
        }),
      },
      configurable: true,
    });
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'granted', requestPermission: vi.fn() },
      configurable: true,
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    expect(container.textContent).toContain('Background Reminders Off');
    expect(container.textContent).not.toContain('Background Reminders Active');
  });

  it('displays Background Reminders Active ONLY when BOTH subscription exists AND preferences are enabled', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      if (url === '/api/medications') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ medications: [] }) });
      }
      if (url === '/api/notifications/vapid-public-key') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ configured: true, publicKey: 'BEl1234567890abcdef' }),
        });
      }
      if (url === '/api/notifications/preferences') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ enabled: true, timezone: 'Africa/Lagos' }), // ENABLED
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve({
          pushManager: { getSubscription: vi.fn().mockResolvedValue({ endpoint: 'https://push.example.com' }) },
        }),
      },
      configurable: true,
    });
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'granted', requestPermission: vi.fn() },
      configurable: true,
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    expect(container.textContent).toContain('✓ Background Reminders Active (Africa/Lagos)');
    expect(container.textContent).toContain('Turn Off Background Reminders');
  });

  it('handles service worker timeout safely without crashing or hanging the page', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      if (url === '/api/medications') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ medications: [] }) });
      }
      if (url === '/api/notifications/vapid-public-key') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ configured: true, publicKey: 'BEl1234567890abcdef' }),
        });
      }
      if (url === '/api/notifications/preferences') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ enabled: false, timezone: 'Africa/Lagos' }),
        });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true });
    // SW ready promise hangs indefinitely
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { ready: new Promise(() => {}) },
      configurable: true,
    });
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'default', requestPermission: vi.fn() },
      configurable: true,
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    // Page mounts cleanly and shows Enable Background Reminders
    expect(container.textContent).toContain('Enable Background Reminders');
    expect(container.textContent).toContain('Background Reminders Off');
  });
});
