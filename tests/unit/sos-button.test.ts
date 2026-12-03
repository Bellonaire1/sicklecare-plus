import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import SosButton, { cleanTelUri } from '@/components/SosButton';
import { getLocalMedicalId } from '@/lib/offline/medicalId';
import { getActiveUserId } from '@/lib/offline/healthLogs';

vi.mock('@/lib/offline/medicalId', () => ({
  getLocalMedicalId: vi.fn(),
}));

vi.mock('@/lib/offline/healthLogs', () => ({
  getActiveUserId: vi.fn(),
}));

// Enable React act environment for jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('cleanTelUri helper', () => {
  it('cleans non-numeric and whitespace characters while keeping leading plus', () => {
    expect(cleanTelUri('+234 801 234 5678')).toBe('+2348012345678');
    expect(cleanTelUri('(080) 123-4567')).toBe('0801234567');
    expect(cleanTelUri('  +1 (555) 019-2834 ')).toBe('+15550192834');
  });
});

describe('SosButton Component (Phase 1 Emergency Assistance)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('renders persistent SOS trigger button with accessible attributes and closed dialog state', async () => {
    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(SosButton));
    });

    const btn = container.querySelector('.sos-button') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toBe('Open Emergency Assistance Options');
    expect(btn.classList.contains('sos-button')).toBe(true);
    expect(btn.textContent).toContain('SOS');
    expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
    expect(btn.getAttribute('aria-expanded')).toBe('false');

    // Modal dialog is not open initially
    expect(container.querySelector('.sos-modal')).toBeNull();
  });

  it('opens emergency dialog on click without triggering misleading alert confirmation', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(SosButton));
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve([]),
    });
    global.fetch = fetchMock;

    const btn = container.querySelector('.sos-button') as HTMLButtonElement;

    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Alert should NEVER be called with "SOS triggered"
    expect(alertSpy).not.toHaveBeenCalled();

    // Modal dialog must be present with required accessibility roles
    const dialog = container.querySelector('.sos-modal') as HTMLDivElement;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(btn.getAttribute('aria-expanded')).toBe('true');

    // Dialog must clearly state no automated alert was sent
    expect(container.textContent).toContain('No automated alert was sent');
    expect(container.textContent).toContain('SickleCare+ does not automatically dial numbers or dispatch emergency services');
  });

  it('fetches and displays saved contacts with user-initiated tel: links and never auto-dials', async () => {
    const mockContacts = [
      { id: 'c1', name: 'Zainab Bello', phone: '+234 801 111 2222', relation: 'Sister' },
      { id: 'c2', name: 'Dr. Okon', phone: '+234 802 333 4444', relation: 'Hematologist' },
    ];

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(mockContacts),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(SosButton));
    });

    const btn = container.querySelector('.sos-button') as HTMLButtonElement;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(container.textContent).toContain('Zainab Bello');
    expect(container.textContent).toContain('(Sister)');
    expect(container.textContent).toContain('Dr. Okon');

    const callLinks = container.querySelectorAll<HTMLAnchorElement>('.sos-call-btn');
    expect(callLinks.length).toBe(2);
    expect(callLinks[0].getAttribute('href')).toBe('tel:+2348011112222');
    expect(callLinks[1].getAttribute('href')).toBe('tel:+2348023334444');

    // Verifies link is user-initiated and no automatic navigation/dial occurred
    expect(callLinks[0].textContent).toContain('Call');
  });

  it('handles empty emergency contacts state honestly with guidance to Medical ID', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve([]),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(SosButton));
    });

    const btn = container.querySelector('.sos-button') as HTMLButtonElement;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(container.textContent).toContain('No emergency contacts have been added yet');
    const link = container.querySelector('a[href="/emergency/medical-id"]') as HTMLAnchorElement;
    expect(link).not.toBeNull();
    const nigeriaCall = container.querySelector('a[href="tel:112"]') as HTMLAnchorElement;
    expect(nigeriaCall).not.toBeNull();
    expect(nigeriaCall.getAttribute('aria-label')).toContain('112');
    expect(container.textContent).toContain('No automated alert was sent');
  });

  it('handles session expiry (HTTP 401) with clear sign-in route', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ code: 'UNAUTHENTICATED' }),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(SosButton));
    });

    const btn = container.querySelector('.sos-button') as HTMLButtonElement;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(container.textContent).toContain('Your session has expired. Sign in to view your online contacts');
    const signInLink = container.querySelector('a[href="/auth?mode=login"]') as HTMLAnchorElement;
    expect(signInLink).not.toBeNull();
  });

  it('falls back to offline cached medical ID contacts when offline', async () => {
    // Simulate offline
    vi.stubGlobal('navigator', { onLine: false });
    vi.mocked(getActiveUserId).mockReturnValue('warrior-123');
    vi.mocked(getLocalMedicalId).mockResolvedValue({
      warriorId: 'warrior-123',
      schemaVersion: 1,
      cachedAt: Date.now(),
      allergies: 'None',
      emergencyContacts: [
        { name: 'Cached Mother', phone: '+234 809 999 8888', relation: 'Parent' },
      ],
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(SosButton));
    });

    const btn = container.querySelector('.sos-button') as HTMLButtonElement;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(container.textContent).toContain('Offline mode: showing contacts cached on this device');
    expect(container.textContent).toContain('Cached Mother');
    const callLink = container.querySelector('.sos-call-btn') as HTMLAnchorElement;
    expect(callLink?.getAttribute('href')).toBe('tel:+2348099998888');

    vi.unstubAllGlobals();
  });

  it('opens dialog in response to sicklecare:open-sos custom event', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve([]),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(SosButton));
    });

    expect(container.querySelector('.sos-modal')).toBeNull();

    await act(async () => {
      window.dispatchEvent(new CustomEvent('sicklecare:open-sos'));
    });

    expect(container.querySelector('.sos-modal')).not.toBeNull();
  });

  it('closes dialog on Escape key and on close button click', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve([]),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(SosButton));
    });

    const btn = container.querySelector('.sos-button') as HTMLButtonElement;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('.sos-modal')).not.toBeNull();

    // Escape closes
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(container.querySelector('.sos-modal')).toBeNull();

    // Reopen and close via dismiss button
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('.sos-modal')).not.toBeNull();

    const closeBtn = container.querySelector('.sos-close-btn') as HTMLButtonElement;
    await act(async () => {
      closeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('.sos-modal')).toBeNull();
  });

  it('explains that offline Medical ID availability depends on opt-in, stored data, and identity verification without unconditional promises', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve([]),
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(SosButton));
    });

    const btn = container.querySelector('.sos-button') as HTMLButtonElement;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const medIdHint = container.querySelector('.sos-medid-hint');
    expect(medIdHint).not.toBeNull();
    expect(medIdHint?.textContent).toContain('Offline access depends on enabling offline opt-in, saving your Emergency Medical ID on this device, and verifying your identity while online');
    expect(medIdHint?.textContent).not.toContain('Responders can view your blood type, baseline Hb, and allergies even without connectivity');
  });
});
