import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import MedicationsPage from '@/app/dashboard/medications/page';
import BottomNav from '@/components/BottomNav';
import { GET as exportUserData } from '@/app/api/users/me/export/route';
import { DELETE as eraseUserData } from '@/app/api/users/me/route';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth/session';

vi.mock('@/lib/db', () => ({
  prisma: {
    user: { findUnique: vi.fn(), delete: vi.fn() },
    medicalId: { findUnique: vi.fn() },
    emergencyContact: { findMany: vi.fn() },
    crisisLog: { findMany: vi.fn(), deleteMany: vi.fn() },
    symptomLog: { findMany: vi.fn(), deleteMany: vi.fn() },
    hydrationLog: { findMany: vi.fn() },
    medication: { findMany: vi.fn() },
    medicationLog: { deleteMany: vi.fn() },
    appointment: { findMany: vi.fn() },
    labResult: { findMany: vi.fn(), deleteMany: vi.fn() },
    medicalRecord: { findMany: vi.fn(), deleteMany: vi.fn() },
    sOSEvent: { findMany: vi.fn(), deleteMany: vi.fn() },
    auditLog: { deleteMany: vi.fn() },
    $transaction: vi.fn((fns) => Promise.all(fns)),
  },
}));

vi.mock('@/lib/auth/session', () => ({
  getSession: vi.fn(),
  clearSession: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/medications',
}));

// Enable React act environment for jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Medications UI, In-App Reminders & Export/Erasure Safety', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
    vi.unstubAllGlobals();
  });

  it('renders BottomNav with accessible Meds navigation link for WARRIOR but NOT for CAREGIVER or PROVIDER', async () => {
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'WARRIOR' }));
    });

    const warriorLinks = Array.from(container.querySelectorAll('a.nav-item'));
    const medsLink = warriorLinks.find((l) => l.textContent?.includes('Meds'));
    expect(medsLink).toBeDefined();
    expect(medsLink?.getAttribute('href')).toBe('/dashboard/medications');
    expect(medsLink?.getAttribute('aria-current')).toBe('page');

    // Caregiver navigation must NOT advertise Meds while linking is pending
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'CAREGIVER' }));
    });
    const caregiverLinks = Array.from(container.querySelectorAll('a.nav-item'));
    expect(caregiverLinks.find((l) => l.textContent?.includes('Meds'))).toBeUndefined();

    // Provider navigation must NOT have Meds
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'PROVIDER' }));
    });
    const providerLinks = Array.from(container.querySelectorAll('a.nav-item'));
    expect(providerLinks.find((l) => l.textContent?.includes('Meds'))).toBeUndefined();
  });

  it('displays pending caregiver-linking placeholder notice when viewed as CAREGIVER', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'cg-1', role: 'CAREGIVER' }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    expect(container.textContent).toContain('Caregiver medication viewing and dose coordination will be available once caregiver-warrior account linking is activated');
  });

  it('supports roving keyboard focus and activation across medication tabs', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs).toHaveLength(3);
    expect(tabs[0].tabIndex).toBe(0);
    expect(tabs[1].tabIndex).toBe(-1);

    await act(async () => {
      tabs[0].focus();
      tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');

    await act(async () => {
      tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('#medication-panel-list')).not.toBeNull();
    expect(container.querySelector('#medication-panel-list')?.getAttribute('aria-labelledby')).toBe('medication-tab-list');

    const updatedTabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    await act(async () => {
      updatedTabs[1].focus();
      updatedTabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    });
    expect(document.activeElement).toBe(updatedTabs[2]);

    await act(async () => {
      updatedTabs[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(document.activeElement).toBe(updatedTabs[1]);

    await act(async () => {
      updatedTabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    });
    expect(document.activeElement).toBe(updatedTabs[0]);

    await act(async () => {
      updatedTabs[2].focus();
      updatedTabs[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(container.querySelector('#medication-panel-add')).not.toBeNull();
    expect(container.querySelector('#medication-panel-add')?.getAttribute('aria-labelledby')).toBe('medication-tab-add');

    root.unmount();
  });

  it('displays non-diagnostic safety notice in Add Medication form', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      if (url === '/api/medications') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    // Switch to Add tab
    const addTabBtn = container.querySelector('button.medication-add-action');
    expect(addTabBtn).toBeDefined();

    await act(async () => {
      addTabBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

     expect(container.textContent).toContain('SickleCare+ never prescribes, calculates, or changes medication dosages');
  });

  it('displays honest in-app reminder disclosure explaining background push limitations', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 'w1', role: 'WARRIOR' }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(MedicationsPage));
    });

    expect(container.textContent).toContain('In-App Reminder Status');
    expect(container.textContent).toContain(
       'Due dose alerts are surfaced inside SickleCare+ while your application is active. Background push notifications to a locked or closed device depend on network availability, browser support, and background processing, so delivery is not guaranteed.',
    );
  });

  it('includes medication logs in data export without cross-account leakage (Phase E)', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-export-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const mockMedicationsWithLogs = [
      {
        id: 'med-exp-1',
        name: 'Hydroxyurea',
        dosage: '500 mg',
        logs: [
          { id: 'log-1', status: 'TAKEN', loggedAt: new Date('2026-03-01T08:00:00Z') },
          { id: 'log-2', status: 'SKIPPED', loggedAt: new Date('2026-03-02T08:00:00Z') },
        ],
      },
    ];

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: 'warrior-export-1',
      email: 'warrior@test.com',
      name: 'Warrior Export',
      middleName: null,
      role: 'WARRIOR',
      isMinor: false,
      emailVerified: true,
      dateOfBirth: '2000-01-01',
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any);

    vi.mocked(prisma.medication.findMany).mockResolvedValueOnce(mockMedicationsWithLogs as any);

    const res = await exportUserData();
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.medications).toHaveLength(1);
    expect(data.medications[0].logs).toHaveLength(2);
    expect(data.medications[0].logs[0].status).toBe('TAKEN');

    // Scoped strictly to session.userId
    expect(prisma.medication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { warriorId: 'warrior-export-1' },
        include: { logs: { orderBy: { loggedAt: 'desc' } } },
      }),
    );
  });

  it('safely handles account erasure by deleting MedicationLog records before User cascade (Phase E)', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-erase-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const res = await eraseUserData();
    expect(res.status).toBe(200);

    // Verify medicationLog.deleteMany was invoked with medication.warriorId constraint
    expect(prisma.medicationLog.deleteMany).toHaveBeenCalledWith({
      where: { medication: { warriorId: 'warrior-erase-1' } },
    });
    // And user.delete was executed
    expect(prisma.user.delete).toHaveBeenCalledWith({
      where: { id: 'warrior-erase-1' },
    });
  });
});
