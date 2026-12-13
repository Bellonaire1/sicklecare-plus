import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import 'fake-indexeddb/auto';
import ProfilePage from '@/app/dashboard/profile/page';
import { getDB, resetDBPromiseForTests } from '@/lib/offline/db';
import {
  isOfflineMedicalIdOptedIn,
  getLocalMedicalId,
  setOfflineMedicalIdOptIn,
} from '@/lib/offline/medicalId';

const mockPush = vi.fn();
const mockRouter = { push: mockPush };
vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('ProfilePage Offline Medical ID Storage UI & Integration Tests', () => {
  let container: HTMLDivElement;

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    resetDBPromiseForTests();
    const db = await getDB();
    if (db) {
      await db.clear('medicalId');
      await db.clear('syncQueue');
    }
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
    vi.restoreAllMocks();
  });

  const mockWarriorProfile = {
    id: 'warrior-99',
    name: 'Chioma Okafor',
    email: 'chioma@example.com',
    role: 'WARRIOR',
    emailVerified: true,
    medicalId: {
      id: 'med-99',
      bloodType: 'O+',
      allergies: 'No known allergies',
      baselineHb: 8.2,
      physicianName: 'Dr. Danladi',
      physicianPhone: '+234 802 123 4567',
    },
    emergencyContacts: [
      { id: 'c-1', name: 'Ngozi Okafor', phone: '+234 803 987 6543', relation: 'Mother' },
    ],
  };

  it('renders offline emergency access section with checkbox unchecked by default', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/users/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockWarriorProfile) });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(ProfilePage));
    });

    expect(container.textContent).toContain('Offline Emergency Access');
    expect(container.textContent).toContain('Save Medical ID offline on this device');

    const checkbox = container.querySelector('#offlineMedicalIdOptIn') as HTMLInputElement;
    expect(checkbox).not.toBeNull();
    expect(checkbox.checked).toBe(false);
    expect(isOfflineMedicalIdOptedIn('warrior-99')).toBe(false);

    // Cache must remain empty
    const cached = await getLocalMedicalId('warrior-99');
    expect(cached).toBeNull();
  });

  it('toggling checkbox ON opts in and immediately caches Medical ID and contacts', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/users/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockWarriorProfile) });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(ProfilePage));
    });

    const checkbox = container.querySelector('#offlineMedicalIdOptIn') as HTMLInputElement;

    await act(async () => {
      checkbox.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(checkbox.checked).toBe(true);
    expect(isOfflineMedicalIdOptedIn('warrior-99')).toBe(true);
    expect(container.textContent).toContain('Offline Medical ID storage enabled on this device');

    const cached = await getLocalMedicalId('warrior-99');
    expect(cached).not.toBeNull();
    expect(cached?.bloodType).toBe('O+');
    expect(cached?.allergies).toBe('No known allergies');
    expect(cached?.baselineHb).toBe(8.2);
    expect(cached?.emergencyContacts).toHaveLength(1);
  });

  it('toggling checkbox OFF immediately purges cached Medical ID', async () => {
    // Start with opted in
    setOfflineMedicalIdOptIn('warrior-99', true);

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/users/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockWarriorProfile) });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(ProfilePage));
    });

    const checkbox = container.querySelector('#offlineMedicalIdOptIn') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);

    // Uncheck
    await act(async () => {
      checkbox.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(checkbox.checked).toBe(false);
    expect(isOfflineMedicalIdOptedIn('warrior-99')).toBe(false);
    expect(container.textContent).toContain('Offline Medical ID removed from this device');

    const db = await getDB();
    const dbRecord = await db?.get('medicalId', 'warrior-99');
    expect(dbRecord).toBeUndefined();
  });

  it('clicking Sign Out clears cached Medical ID and opt-in consent', async () => {
    setOfflineMedicalIdOptIn('warrior-99', true);

    global.fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/users/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockWarriorProfile) });
      }
      if (url === '/api/auth/csrf') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ csrfToken: 'mock-csrf-token' }) });
      }
      if (url === '/api/auth/logout' && init?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ message: 'Signed out' }) });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(ProfilePage));
    });

    // Verify initially opted in
    expect(isOfflineMedicalIdOptedIn('warrior-99')).toBe(true);

    const signOutBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Sign Out'
    );
    expect(signOutBtn).not.toBeUndefined();

    await act(async () => {
      signOutBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(mockPush).toHaveBeenCalledWith('/auth?mode=login');
    expect(isOfflineMedicalIdOptedIn('warrior-99')).toBe(false);

    const db = await getDB();
    const remaining = await db?.getAll('medicalId');
    expect(remaining).toHaveLength(0);
  });

  it('on opt-out clearing failure, retains a clear warning, keeps box checked, and offers a retry path', async () => {
    setOfflineMedicalIdOptIn('warrior-99', true);

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/users/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockWarriorProfile) });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(ProfilePage));
    });

    const db = await getDB();
    if (db) {
      const originalDelete = db.delete.bind(db);
      const deleteSpy = vi.spyOn(db, 'delete').mockImplementationOnce(async () => {
        throw new Error('IndexedDB transaction abort');
      });
      deleteSpy.mockImplementation(originalDelete);
    }

    const checkbox = container.querySelector('#offlineMedicalIdOptIn') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);

    // Attempt to uncheck
    await act(async () => {
      checkbox.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // Misleading success message must NEVER be shown
    expect(container.textContent).not.toContain('Offline Medical ID removed from this device');
    // Warning banner must be displayed
    expect(container.textContent).toContain('Removal Failed');
    expect(container.textContent).toContain('IndexedDB transaction abort');

    // Retry button must be present
    const retryBtn = container.querySelector('button[aria-label="Retry removing offline data"]') as HTMLButtonElement;
    expect(retryBtn).not.toBeNull();

    // Now clicking Retry Removal succeeds
    await act(async () => {
      retryBtn.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // Now success notice is displayed
    expect(container.textContent).toContain('Offline Medical ID removed from this device');
    // Warning banner is cleared
    expect(container.querySelector('button[aria-label="Retry removing offline data"]')).toBeNull();
    expect(checkbox.checked).toBe(false);
  });
});
