import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import LogPage from '@/app/dashboard/log/page';
import { POST as crisisPostHandler } from '@/app/api/crisis-logs/route';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth/session';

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

describe('Crisis Log API — Severity Derivation (PRD Section 54)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  function setupAuthMocks() {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ id: 'warrior-1', role: 'WARRIOR' }),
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

  it('does NOT display high pain prompt when painScore is below 8', async () => {
    setupAuthMocks();

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(LogPage));
    });

    const locationInput = container.querySelector('#bodyLocation') as HTMLInputElement;
    const painRange = container.querySelector('#painScore') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(locationInput, 'Arm');
      setInputValue(painRange, '6');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Alert prompt should NOT be present
    expect(container.querySelector('.high-pain-alert-box')).toBeNull();
  });

  it('displays non-automatic emergency assistance prompt when painScore is 8 or higher', async () => {
    setupAuthMocks();

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(LogPage));
    });

    const locationInput = container.querySelector('#bodyLocation') as HTMLInputElement;
    const painRange = container.querySelector('#painScore') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(locationInput, 'Chest');
      setInputValue(painRange, '9');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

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
  });

  it('dispatches sicklecare:open-sos when user clicks View Emergency Options', async () => {
    setupAuthMocks();

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(LogPage));
    });

    const locationInput = container.querySelector('#bodyLocation') as HTMLInputElement;
    const painRange = container.querySelector('#painScore') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(locationInput, 'Abdomen');
      setInputValue(painRange, '8');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const alertBox = container.querySelector('.high-pain-alert-box') as HTMLDivElement;
    expect(alertBox).not.toBeNull();

    const openSosSpy = vi.fn();
    window.addEventListener('sicklecare:open-sos', openSosSpy);

    const sosBtn = alertBox.querySelector('.high-pain-sos-btn') as HTMLButtonElement;
    await act(async () => {
      sosBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(openSosSpy).toHaveBeenCalledTimes(1);
    // Alert prompt is dismissed after user selects option
    expect(container.querySelector('.high-pain-alert-box')).toBeNull();

    window.removeEventListener('sicklecare:open-sos', openSosSpy);
  });

  it('dismisses high pain prompt when user clicks Dismiss / I am okay without calling emergency event', async () => {
    setupAuthMocks();

    const root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(LogPage));
    });

    const locationInput = container.querySelector('#bodyLocation') as HTMLInputElement;
    const painRange = container.querySelector('#painScore') as HTMLInputElement;
    const form = container.querySelector('form') as HTMLFormElement;

    await act(async () => {
      setInputValue(locationInput, 'Back');
      setInputValue(painRange, '10');
    });

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const alertBox = container.querySelector('.high-pain-alert-box') as HTMLDivElement;
    expect(alertBox).not.toBeNull();

    const openSosSpy = vi.fn();
    window.addEventListener('sicklecare:open-sos', openSosSpy);

    const dismissBtn = alertBox.querySelector('.high-pain-dismiss-btn') as HTMLButtonElement;
    await act(async () => {
      dismissBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Prompt is dismissed
    expect(container.querySelector('.high-pain-alert-box')).toBeNull();
    // SOS was NOT called
    expect(openSosSpy).not.toHaveBeenCalled();

    window.removeEventListener('sicklecare:open-sos', openSosSpy);
  });
});
