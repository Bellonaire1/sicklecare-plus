import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import 'fake-indexeddb/auto';
import EmergencyMedicalIdCard, {
  formatAllergies,
  formatCachedDate,
  EmergencyMedicalIdCardProps,
} from '@/components/EmergencyMedicalIdCard';
import EmergencyMedicalIdPage from '@/app/emergency/medical-id/page';
import { getDB, resetDBPromiseForTests } from '@/lib/offline/db';
import {
  setOfflineMedicalIdOptIn,
  saveLocalMedicalId,
  clearLocalMedicalId,
} from '@/lib/offline/medicalId';
import { ACTIVE_USER_ID_KEY } from '@/lib/offline/healthLogs';

const mockPush = vi.fn();
const mockRouter = { push: mockPush };
vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('Emergency Medical ID Card (Unit & Integration Tests)', () => {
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

  const mockLiveResponse = {
    id: 'med-101',
    warriorId: 'warrior-101',
    name: 'Amara Kanu',
    bloodType: 'B+',
    allergies: 'Penicillin, Peanuts',
    baselineHb: 7.8,
    physicianName: 'Dr. Fatima Bello',
    physicianPhone: '+234 803 111 2233',
    emergencyContacts: [
      { id: 'c-1', name: 'Emeka Kanu', phone: '+234 802 333 4455', relation: 'Brother' },
      { id: 'c-2', name: 'Amina Kanu', phone: '+234 805 666 7788', relation: 'Mother' },
    ],
  };

  it('keeps Call 112 available on the public emergency page without exposing private data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }),
    }));

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(EmergencyMedicalIdPage));
    });

    const call112 = container.querySelector('a[href="tel:112"]') as HTMLAnchorElement;
    expect(call112).not.toBeNull();
    expect(call112.getAttribute('aria-label')).toContain('112');
    expect(container.querySelector('[data-testid="emergency-contacts"]')).toBeNull();
    expect(container.textContent).not.toContain('Emeka Kanu');
    expect(container.textContent).not.toContain('Amara Kanu');
    root.unmount();
  });

  describe('Formatting Helpers', () => {
    it('formatAllergies handles specific allergies, none known, and not provided', () => {
      expect(formatAllergies('Penicillin')).toEqual({ text: 'Penicillin', state: 'specific' });
      expect(formatAllergies('No known allergies')).toEqual({ text: 'No known allergies', state: 'none-known' });
      expect(formatAllergies('None known')).toEqual({ text: 'No known allergies', state: 'none-known' });
      expect(formatAllergies('none')).toEqual({ text: 'No known allergies', state: 'none-known' });
      expect(formatAllergies('Not provided')).toEqual({ text: 'Not provided', state: 'not-provided' });
      expect(formatAllergies('')).toEqual({ text: 'Not provided', state: 'not-provided' });
      expect(formatAllergies(null)).toEqual({ text: 'Not provided', state: 'not-provided' });
      expect(formatAllergies(undefined)).toEqual({ text: 'Not provided', state: 'not-provided' });
    });

    it('formatCachedDate returns a non-empty formatted date string', () => {
      const formatted = formatCachedDate(1700000000000);
      expect(typeof formatted).toBe('string');
      expect(formatted.length).toBeGreaterThan(5);
    });
  });

  describe('Online Live Data Presentation', () => {
    it('fetches and displays live server data with Live badge, clinical fields, and tel: links', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url === '/api/medical-id') {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => mockLiveResponse,
            });
          }
          return Promise.reject(new Error('Unknown URL'));
        }),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      // Verify Live Badge & Name
      const liveBadge = container.querySelector('[data-testid="badge-live"]');
      expect(liveBadge).not.toBeNull();
      expect(liveBadge?.textContent).toContain('Live Server Record');

      const warriorName = container.querySelector('[data-testid="warrior-name"]');
      expect(warriorName?.textContent).toBe('Amara Kanu');

      // Verify Blood Group (explicitly check it is labeled Blood Group and NOT genotype)
      const bloodType = container.querySelector('[data-testid="blood-type"]');
      expect(bloodType?.textContent).toBe('B+');
      expect(container.textContent).toContain('Blood Group (ABO/Rh)');
      expect(container.textContent).not.toContain('Genotype: B+');

      // Verify Baseline Hb with g/dL units
      const baselineHb = container.querySelector('[data-testid="baseline-hb"]');
      expect(baselineHb?.textContent).toBe('7.8 g/dL');

      // Verify Allergies
      const allergies = container.querySelector('[data-testid="allergies"]');
      expect(allergies?.textContent).toBe('Penicillin, Peanuts');

      // Verify Physician Name and tel: link
      const physicianName = container.querySelector('[data-testid="physician-name"]');
      expect(physicianName?.textContent).toBe('Dr. Fatima Bello');

      const physicianPhoneLink = container.querySelector('[data-testid="physician-phone"]') as HTMLAnchorElement;
      expect(physicianPhoneLink).not.toBeNull();
      expect(physicianPhoneLink.href).toBe('tel:+2348031112233');

      // Verify Emergency Contacts list with tel: links
      const contactsList = container.querySelector('[data-testid="emergency-contacts"]');
      expect(contactsList).not.toBeNull();
      const phoneLinks = contactsList?.querySelectorAll('a[href^="tel:"]');
      expect(phoneLinks?.length).toBe(2);
      expect((phoneLinks?.[0] as HTMLAnchorElement).href).toBe('tel:+2348023334455');
      expect((phoneLinks?.[1] as HTMLAnchorElement).href).toBe('tel:+2348056667788');

      // Verify Mandatory UX & Safety Disclaimers
      expect(container.querySelector('[data-testid="dialer-notice"]')?.textContent).toContain(
        'Tapping a phone number opens your device',
      );
      expect(container.querySelector('[data-testid="disclaimer-notice"]')?.textContent).toContain(
        'user-maintained reference card',
      );
      expect(container.querySelector('[data-testid="lockscreen-notice"]')?.textContent).toContain(
        'accessible only while this device is unlocked',
      );
    });

    it('refreshes the local offline cache when user has opted in', async () => {
      // Opt in for warrior-101
      setOfflineMedicalIdOptIn('warrior-101', true);

      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url === '/api/medical-id') {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => mockLiveResponse,
            });
          }
          return Promise.reject(new Error('Unknown URL'));
        }),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      // Verify record was saved in IndexedDB
      const db = await getDB();
      const cached = await db?.get('medicalId', 'warrior-101');
      expect(cached).toBeDefined();
      expect(cached?.warriorId).toBe('warrior-101');
      expect(cached?.name).toBe('Amara Kanu');
      expect(cached?.bloodType).toBe('B+');
      expect(cached?.baselineHb).toBe(7.8);
      expect(cached?.emergencyContacts).toHaveLength(2);
    });

    it('displays fallback placeholders when optional fields are null or empty', async () => {
      const minimalResponse = {
        id: 'med-102',
        warriorId: 'warrior-102',
        name: null,
        bloodType: null,
        allergies: 'Not provided',
        baselineHb: null,
        physicianName: null,
        physicianPhone: null,
        emergencyContacts: [],
      };

      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url === '/api/medical-id') {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => minimalResponse,
            });
          }
          return Promise.reject(new Error('Unknown URL'));
        }),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      expect(container.querySelector('[data-testid="warrior-name"]')?.textContent).toBe(
        'Warrior (Name Not Recorded)',
      );
      expect(container.querySelector('[data-testid="blood-type"]')?.textContent).toBe('Not recorded');
      expect(container.querySelector('[data-testid="baseline-hb"]')?.textContent).toBe('Not recorded');
      expect(container.querySelector('[data-testid="allergies"]')?.textContent).toBe('Not provided');
      expect(container.querySelector('[data-testid="physician-name"]')?.textContent).toBe('Not recorded');
      expect(container.querySelector('[data-testid="physician-phone"]')?.textContent).toBe('Not recorded');
      expect(container.querySelector('[data-testid="empty-contacts"]')?.textContent).toContain(
        'No emergency contacts registered',
      );
    });

    it('correctly maps None known allergies to No known allergies on live render', async () => {
      const allergyResponse = {
        ...mockLiveResponse,
        allergies: 'None known',
      };

      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url === '/api/medical-id') {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => allergyResponse,
            });
          }
          return Promise.reject(new Error('Unknown URL'));
        }),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      expect(container.querySelector('[data-testid="allergies"]')?.textContent).toBe('No known allergies');
    });
  });

  describe('Unauthenticated & Error States', () => {
    it('displays unauthenticated state with login link when server responds with 401', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url === '/api/medical-id') {
            return Promise.resolve({
              ok: false,
              status: 401,
              json: async () => ({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }),
            });
          }
          return Promise.reject(new Error('Unknown URL'));
        }),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      const unauthCard = container.querySelector('[data-testid="unauthenticated-state"]');
      expect(unauthCard).not.toBeNull();
      expect(unauthCard?.textContent).toContain('Authentication Required');
      const loginLink = unauthCard?.querySelector('a[href*="/auth"]') as HTMLAnchorElement;
      expect(loginLink).not.toBeNull();
      expect(container.querySelector('[data-testid="medical-id-card"]')).toBeNull();
    });

    it('displays general error state when server responds with 500', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url === '/api/medical-id') {
            return Promise.resolve({
              ok: false,
              status: 500,
              json: async () => ({ message: 'Internal server error' }),
            });
          }
          return Promise.reject(new Error('Unknown URL'));
        }),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      const errorCard = container.querySelector('[data-testid="error-state"]');
      expect(errorCard).not.toBeNull();
      expect(errorCard?.textContent).toContain('Internal server error');
    });
  });

  describe('Offline & Cache Ownership Protection', () => {
    it('fails safe on cold start offline when session identity cannot be verified', async () => {
      // Simulate cached data for warrior-101 in IndexedDB
      setOfflineMedicalIdOptIn('warrior-101', true);
      await saveLocalMedicalId(mockLiveResponse);

      // Network is offline on cold start
      vi.stubGlobal(
        'fetch',
        vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
      );

      const root = createRoot(container);
      await act(async () => {
        // No verified warriorId is passed or known
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      // Must show offline-locked state, NOT the cached medical record
      const lockedState = container.querySelector('[data-testid="offline-locked-state"]');
      expect(lockedState).not.toBeNull();
      expect(lockedState?.textContent).toContain('Offline — Identity Unavailable');
      expect(lockedState?.textContent).toContain(
        'To protect sensitive health information, this device does not expose cached medical records without verified authentication',
      );

      // Sensitive card content must NOT be exposed
      expect(container.querySelector('[data-testid="medical-id-card"]')).toBeNull();
      expect(container.textContent).not.toContain('Amara Kanu');
      expect(container.textContent).not.toContain('Penicillin, Peanuts');

      // Must NOT redirect unauthenticated offline users to login
      expect(mockPush).not.toHaveBeenCalled();
    });

    it('displays cached card with stale warning and timestamp when verified session transitions offline', async () => {
      // Opt in and save cache
      setOfflineMedicalIdOptIn('warrior-101', true);
      await saveLocalMedicalId(mockLiveResponse);

      // Fetch rejects (network offline)
      vi.stubGlobal(
        'fetch',
        vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
      );

      const root = createRoot(container);
      await act(async () => {
        // Authenticated warrior identity is verified
        root.render(
          React.createElement<EmergencyMedicalIdCardProps>(EmergencyMedicalIdCard, {
            initialVerifiedWarriorId: 'warrior-101',
          }),
        );
      });

      // Verify Cached Badge and Stale Banner
      const cachedBadge = container.querySelector('[data-testid="badge-cached"]');
      expect(cachedBadge).not.toBeNull();
      expect(cachedBadge?.textContent).toContain('Cached Offline');

      const staleWarning = container.querySelector('[data-testid="stale-warning"]');
      expect(staleWarning).not.toBeNull();
      expect(staleWarning?.textContent).toContain('Offline Record Notice');
      expect(staleWarning?.textContent).toContain('Last cached on this device:');

      // Verify Cached clinical details
      expect(container.querySelector('[data-testid="blood-type"]')?.textContent).toBe('B+');
      expect(container.querySelector('[data-testid="baseline-hb"]')?.textContent).toBe('7.8 g/dL');
      expect(container.querySelector('[data-testid="allergies"]')?.textContent).toBe('Penicillin, Peanuts');
    });

    it('displays no-cache state when verified warrior is offline but has not opted in', async () => {
      // No opt-in for warrior-101
      vi.stubGlobal(
        'fetch',
        vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(
          React.createElement<EmergencyMedicalIdCardProps>(EmergencyMedicalIdCard, {
            initialVerifiedWarriorId: 'warrior-101',
          }),
        );
      });

      const noCacheState = container.querySelector('[data-testid="no-cache-state"]');
      expect(noCacheState).not.toBeNull();
       expect(noCacheState?.textContent).toContain('No medical details added yet');
       expect(noCacheState?.querySelector('a[href="/dashboard/profile"]')?.textContent).toContain('Complete Medical ID');
      expect(container.querySelector('[data-testid="medical-id-card"]')).toBeNull();
    });

    it('displays corrupted-cache state when IndexedDB record is invalid or damaged', async () => {
      setOfflineMedicalIdOptIn('warrior-101', true);
      const db = await getDB();
      // Put invalid object with wrong schemaVersion
      await db?.put('medicalId', {
        warriorId: 'warrior-101',
        schemaVersion: 999, // incompatible schema
        allergies: 'None',
        emergencyContacts: 'not-an-array' as any,
        cachedAt: Date.now(),
      });

      vi.stubGlobal(
        'fetch',
        vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(
          React.createElement<EmergencyMedicalIdCardProps>(EmergencyMedicalIdCard, {
            initialVerifiedWarriorId: 'warrior-101',
          }),
        );
      });

      const corruptedState = container.querySelector('[data-testid="corrupted-cache-state"]');
      expect(corruptedState).not.toBeNull();
      expect(corruptedState?.textContent).toContain('Damaged Offline Record');
      expect(container.querySelector('[data-testid="medical-id-card"]')).toBeNull();
    });

    it('purges sensitive card data and transitions to unauthenticated when storage event indicates logout in another tab', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url === '/api/medical-id') {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => mockLiveResponse,
            });
          }
          return Promise.reject(new Error('Unknown URL'));
        }),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      // Verify card was mounted and showing live data
      expect(container.querySelector('[data-testid="warrior-name"]')?.textContent).toBe('Amara Kanu');

      // Dispatch cross-tab storage event indicating logout in another tab
      await act(async () => {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: ACTIVE_USER_ID_KEY,
            newValue: null,
            oldValue: 'warrior-101',
          }),
        );
      });

      // Card must be unmounted and showing unauthenticated state
      expect(container.querySelector('[data-testid="medical-id-card"]')).toBeNull();
      expect(container.querySelector('[data-testid="unauthenticated-state"]')).not.toBeNull();
      expect(container.textContent).not.toContain('Amara Kanu');
      expect(container.textContent).toContain('Your session has ended or switched');
    });

    it('purges sensitive card data when storage event indicates user switch in another tab', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url === '/api/medical-id') {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => mockLiveResponse,
            });
          }
          return Promise.reject(new Error('Unknown URL'));
        }),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      expect(container.querySelector('[data-testid="warrior-name"]')?.textContent).toBe('Amara Kanu');

      // Dispatch cross-tab storage event indicating different user logged in
      await act(async () => {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: ACTIVE_USER_ID_KEY,
            newValue: 'warrior-999',
            oldValue: 'warrior-101',
          }),
        );
      });

      expect(container.querySelector('[data-testid="medical-id-card"]')).toBeNull();
      expect(container.querySelector('[data-testid="unauthenticated-state"]')).not.toBeNull();
      expect(container.textContent).not.toContain('Amara Kanu');
    });

    it('never restores a stale Medical ID response after an account switch', async () => {
      let resolveFetch!: (response: unknown) => void;
      vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Promise(resolve => { resolveFetch = resolve; })));
      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement<EmergencyMedicalIdCardProps>(EmergencyMedicalIdCard, { initialVerifiedWarriorId: 'warrior-101' }));
      });
      await act(async () => {
        window.dispatchEvent(new StorageEvent('storage', { key: ACTIVE_USER_ID_KEY, oldValue: 'warrior-101', newValue: 'warrior-999' }));
      });
      await act(async () => {
        resolveFetch({ ok: true, status: 200, json: async () => mockLiveResponse });
      });
      expect(container.querySelector('[data-testid="medical-id-card"]')).toBeNull();
      expect(container.querySelector('[data-testid="unauthenticated-state"]')).not.toBeNull();
      expect(container.textContent).not.toContain('Amara Kanu');
      await act(async () => root.unmount());
    });

    it('prevents cache writes when opt-out occurs while an API request is in-flight', async () => {
      // Opt in initially
      setOfflineMedicalIdOptIn('warrior-101', true);

      let resolveFetch: (val: any) => void = () => {};
      const pendingFetch = new Promise((resolve) => {
        resolveFetch = resolve;
      });

      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation((url: string) => {
          if (url === '/api/medical-id') {
            return pendingFetch;
          }
          return Promise.reject(new Error('Unknown URL'));
        }),
      );

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(EmergencyMedicalIdCard));
      });

      // While fetch is pending, user revokes opt-in
      setOfflineMedicalIdOptIn('warrior-101', false);

      // Now fetch finishes
      await act(async () => {
        resolveFetch({
          ok: true,
          status: 200,
          json: async () => mockLiveResponse,
        });
      });

      // Verify that IndexedDB was NOT populated with a cached record
      const db = await getDB();
      const cached = await db?.get('medicalId', 'warrior-101');
      expect(cached).toBeUndefined();
    });
  });

  describe('Page Entry Point (src/app/emergency/medical-id/page.tsx)', () => {
    it('renders the EmergencyMedicalIdCard component from the App Router page wrapper', () => {
      const root = createRoot(container);
      act(() => {
        root.render(React.createElement(EmergencyMedicalIdPage));
      });
      expect(container.querySelector('[data-testid="loading-state"]')).not.toBeNull();
    });
  });
});
