import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import OnboardingStep3 from '@/app/onboarding/step-3/page';
import { POST as emergencyContactsHandler } from '@/app/api/emergency-contacts/route';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth/session';

vi.mock('@/lib/db', () => ({
  prisma: {
    emergencyContact: {
      create: vi.fn(),
    },
  },
}));

vi.mock('@/lib/auth/session', () => ({
  getSession: vi.fn(),
}));

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

// Enable React act environment for jsdom
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('POST /api/emergency-contacts (isolated unit tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null);

    const req = new Request('http://localhost:3000/api/emergency-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Primary Contact',
        phone: '+234 801 234 5678',
        relation: 'Emergency Contact',
      }),
    });

    const res = await emergencyContactsHandler(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHENTICATED');
  });

  it('rejects invalid inputs with 400', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-123',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const req = new Request('http://localhost:3000/api/emergency-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '', // missing required name
        phone: '',
        relation: '',
      }),
    });

    const res = await emergencyContactsHandler(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
  });

  it('creates an emergency contact with 201 on valid authenticated input', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-123',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const mockCreated = {
      id: 'contact-456',
      warriorId: 'warrior-123',
      name: 'Primary Emergency Contact',
      phone: '+234 801 234 5678',
      relation: 'Emergency Contact',
    };
    vi.mocked(prisma.emergencyContact.create).mockResolvedValueOnce(mockCreated as any);

    const req = new Request('http://localhost:3000/api/emergency-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Primary Emergency Contact',
        phone: '+234 801 234 5678',
        relation: 'Emergency Contact',
      }),
    });

    const res = await emergencyContactsHandler(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBe('contact-456');
    expect(prisma.emergencyContact.create).toHaveBeenCalledWith({
      data: {
        warriorId: 'warrior-123',
        name: 'Primary Emergency Contact',
        phone: '+234 801 234 5678',
        relation: 'Emergency Contact',
      },
    });
  });
});

describe('OnboardingStep3 Component (DOM & Interaction Tests)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
    localStorage.clear();
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('renders step 3 with emergency phone field, future-feature note, and no caregiver email input', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    // Caregiver email field must NOT be in the document
    const caregiverInput = container.querySelector('#caregiver-email');
    expect(caregiverInput).toBeNull();

    // Emergency phone input must be present
    const phoneInput = container.querySelector('#emergency-phone') as HTMLInputElement;
    expect(phoneInput).not.toBeNull();

    // Modest future-feature note must be present
    expect(container.textContent).toContain('Caregiver linking will be available in a future update.');
    expect(container.textContent).not.toContain('They will receive an invite to view your health updates');

    // Skip button must be present
    const skipBtn = container.querySelector('button[aria-label*="Skip emergency contact"]') as HTMLButtonElement;
    expect(skipBtn).not.toBeNull();
  });

  it('contains only verified copy and does not claim unimplemented features (SOS dial, offline Medical ID)', async () => {
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    const text = container.textContent || '';

    // Must NOT claim unimplemented features
    expect(text).not.toContain('dialed during SOS');
    expect(text).not.toContain('SOS alerts');
    expect(text).not.toContain('Offline Medical ID');
    expect(text).not.toContain('displayed on your Emergency Medical ID');
    expect(text).not.toContain('first responders have immediate access');

    // Must contain accurate, reassuring copy
    expect(text).toContain('Emergency Contact Setup');
    expect(text).toContain('This phone number will be saved to your profile for emergency reference.');
    expect(text).toContain('A trusted phone number stored securely on your account profile.');
    expect(text).toContain('Health Logging');
  });

  it('clicking Skip For Now directly navigates immediately without API call', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    const skipBtn = container.querySelector('button[aria-label*="Skip emergency contact"]') as HTMLButtonElement;
    expect(skipBtn).not.toBeNull();

    await act(async () => {
      skipBtn.click();
    });

    expect(fetchMock).not.toHaveBeenCalledWith('/api/emergency-contacts', expect.anything());
    expect(localStorage.getItem('sc_show_celebration')).toBe('true');
    expect(mockPush).toHaveBeenCalledWith('/dashboard');
  });

  it('successfully submits emergency phone and navigates to /dashboard', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      if (url === '/api/emergency-contacts' && init?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: () => Promise.resolve({ id: 'contact-1', phone: '+234 801 234 5678' }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    const phoneInput = container.querySelector('#emergency-phone') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(phoneInput, '+234 801 234 5678');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/emergency-contacts',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Primary Emergency Contact',
          phone: '+234 801 234 5678',
          relation: 'Emergency Contact',
        }),
      })
    );

    expect(localStorage.getItem('sc_show_celebration')).toBe('true');
    expect(mockPush).toHaveBeenCalledWith('/dashboard');
  });

  it('rejects malformed emergency phone locally without calling the API', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    const phoneInput = container.querySelector('#emergency-phone') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(phoneInput, 'abc');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Must not call emergency contacts API
    expect(fetchMock).not.toHaveBeenCalledWith('/api/emergency-contacts', expect.anything());
    // Must display error message
    expect(container.textContent).toContain('Enter a valid phone number');
    // Must not navigate away
    expect(mockPush).not.toHaveBeenCalledWith('/dashboard');
  });

  it('displays user-facing server error without leaking sensitive/internal details and allows retry', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      if (url === '/api/emergency-contacts' && init?.method === 'POST') {
        return Promise.resolve({
          ok: false,
          status: 500,
          json: () => Promise.resolve({ code: 'INTERNAL_ERROR', message: 'Raw database connection pool exhausted' }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    const phoneInput = container.querySelector('#emergency-phone') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(phoneInput, '+234 801 234 5678');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Error banner must show user-friendly message, NOT raw internal message
    expect(container.textContent).toContain('Unable to save emergency contact due to a server error');
    expect(container.textContent).not.toContain('database connection pool');

    // Entered phone number must NOT be discarded
    expect(phoneInput.value).toBe('+234 801 234 5678');
    // User must NOT be prematurely redirected
    expect(mockPush).not.toHaveBeenCalledWith('/dashboard');

    // User can now retry or click skip
    const skipBtn = container.querySelector('button[aria-label*="Skip emergency contact"]') as HTMLButtonElement;
    await act(async () => {
      skipBtn.click();
    });

    expect(mockPush).toHaveBeenCalledWith('/dashboard');
    expect(localStorage.getItem('sc_show_celebration')).toBe('true');
  });

  it('handles network failure (fetch throws) with clear connectivity message', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      if (url === '/api/emergency-contacts' && init?.method === 'POST') {
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    const phoneInput = container.querySelector('#emergency-phone') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(phoneInput, '+234 801 234 5678');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Error banner must show clear network connectivity message
    expect(container.textContent).toContain('Network connection error. Please check your internet connection');
    expect(phoneInput.value).toBe('+234 801 234 5678');
    expect(mockPush).not.toHaveBeenCalledWith('/dashboard');
  });

  it('sanitizes HTTP 400 responses with a fixed user-friendly message without displaying arbitrary server messages', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      if (url === '/api/emergency-contacts' && init?.method === 'POST') {
        return Promise.resolve({
          ok: false,
          status: 400,
          json: () => Promise.resolve({
            code: 'INVALID_INPUT',
            message: 'Raw database constraint failed on column phone in emergency_contacts table',
          }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    const phoneInput = container.querySelector('#emergency-phone') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(phoneInput, '+234 801 234 5678');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Must show fixed message and NOT arbitrary backend message
    expect(container.textContent).toContain('Please enter a valid emergency contact phone number.');
    expect(container.textContent).not.toContain('Raw database constraint failed');
    expect(container.textContent).not.toContain('emergency_contacts table');

    // Phone input preserved
    expect(phoneInput.value).toBe('+234 801 234 5678');
    expect(mockPush).not.toHaveBeenCalledWith('/dashboard');
  });

  it('handles HTTP 401 session expiry explicitly with sign-in link and without claiming contact was saved', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      if (url === '/api/emergency-contacts' && init?.method === 'POST') {
        return Promise.resolve({
          ok: false,
          status: 401,
          json: () => Promise.resolve({ code: 'UNAUTHENTICATED', message: 'Session expired' }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    const phoneInput = container.querySelector('#emergency-phone') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(phoneInput, '+234 801 234 5678');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Error banner must explain that session has expired
    expect(container.textContent).toContain('Your session has expired. Please sign in again to continue.');

    // Must provide a clear route to sign in again
    const signInLink = container.querySelector('a[href="/auth?mode=login"]') as HTMLAnchorElement;
    expect(signInLink).not.toBeNull();
    expect(signInLink.textContent).toContain('Go to Sign In');

    // Must NOT claim contact was saved or redirect to dashboard or set celebration
    expect(mockPush).not.toHaveBeenCalledWith('/dashboard');
    expect(localStorage.getItem('sc_show_celebration')).toBeNull();

    // Phone input should still be preserved
    expect(phoneInput.value).toBe('+234 801 234 5678');
  });

  it('allows finishing directly when phone is empty (optional behavior)', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'u1', role: 'WARRIOR' }),
        });
      }
      return Promise.reject(new Error(`Unexpected fetch to ${url}`));
    });
    global.fetch = fetchMock;

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(OnboardingStep3));
    });

    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // No emergency contact API call needed
    expect(fetchMock).not.toHaveBeenCalledWith('/api/emergency-contacts', expect.anything());
    // Navigates directly
    expect(mockPush).toHaveBeenCalledWith('/dashboard');
    expect(localStorage.getItem('sc_show_celebration')).toBe('true');
  });
});
