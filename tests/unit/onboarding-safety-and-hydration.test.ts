import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot, hydrateRoot, Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

import OnboardingStep1 from '@/app/onboarding/step-1/page';
import OnboardingStep2 from '@/app/onboarding/step-2/page';
import LogPage from '@/app/dashboard/log/page';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function waitForCondition(predicate: () => boolean, maxSteps = 100): Promise<void> {
  for (let i = 0; i < maxSteps; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Timed out waiting for condition');
}

async function waitForText(container: HTMLElement, text: string): Promise<void> {
  try {
    await waitForCondition(() => Boolean(container.textContent?.includes(text)));
  } catch {
    throw new Error(`Expected text "${text}" in container, got: ${container.textContent}`);
  }
}

describe('SC-SAFETY-01: Unsupported Medical Claims & Hydration Goal Defaults', () => {
  let container: HTMLDivElement;
  let roots: Root[];

  function mount(element: React.ReactElement): Root {
    const root = createRoot(container);
    roots.push(root);
    act(() => {
      root.render(element);
    });
    return root;
  }

  function mockAuthenticatedFetch(): void {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url === '/api/auth/me') {
          return Promise.resolve(
            new Response(JSON.stringify({ id: 'warrior-1', role: 'WARRIOR' }), { status: 200 }),
          );
        }
        return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
      }),
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    roots = [];
    container = document.createElement('div');
    document.body.appendChild(container);
    mockAuthenticatedFetch();
  });

  afterEach(() => {
    for (const root of [...roots]) {
      act(() => root.unmount());
    }
    roots = [];
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (container.parentNode) container.parentNode.removeChild(container);
  });

  it('OnboardingStep1 removes unsupported crisis-prevention claims and preserves goal selection & navigation', async () => {
    mount(React.createElement(OnboardingStep1));
    await waitForText(container, 'Step 1 of 3');

    const text = container.textContent ?? '';
    expect(text).not.toContain('Crisis Prevention');
    expect(text).not.toContain('Your intelligent companion for crisis prevention');
    expect(text).not.toContain('Catch triggers early');

    expect(text).toContain('Pain & Symptom Logging');
    expect(text).toContain('Log pain and symptoms, track daily hydration, review personal patterns, and access emergency information');

    // Toggle hydration goal and continue to Step 2
    const hydrationGoalBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Hydration & Pain'),
    ) as HTMLButtonElement;
    expect(hydrationGoalBtn).toBeDefined();
    act(() => {
      hydrationGoalBtn.click();
    });
    expect(hydrationGoalBtn.getAttribute('aria-pressed')).toBe('true');

    const continueBtn = container.querySelector('button[aria-label*="continue to step 2"]') as HTMLButtonElement;
    act(() => {
      continueBtn.click();
    });

    expect(JSON.parse(localStorage.getItem('sc_onboarding_focus') ?? '[]')).toContain('hydration');
    expect(mockPush).toHaveBeenCalledWith('/onboarding/step-2');
  });

  it('OnboardingStep2 removes unsupported AI/record/distress claims and avoids silent 3.0 L/day default', async () => {
    mount(React.createElement(OnboardingStep2));
    await waitForText(container, 'Step 2 of 3');

    const text = container.textContent ?? '';
    expect(text).not.toContain('Evidence-based health guidance backed by clinical safety guardrails');
    expect(text).not.toContain('Permanent Health Records');
    expect(text).not.toContain('Smart Distress Detection');
    expect(text).not.toContain('Detects distress language and surfaces an immediate SOS alert');
    expect(text).not.toContain('3.0 L/day');

    expect(text).toContain('Not set');
    expect(text).toContain('Hydration needs are individual. Follow the fluid guidance recommended by your healthcare team');
    expect(text).toContain('Educational AI Assistant');
    expect(text).toContain('Recorded Health History');
    expect(text).toContain('Access to Emergency Options');

    // Clicking Continue without choosing a goal MUST NOT persist sc_hydration_goal
    const continueBtn = container.querySelector('button[aria-label*="continue to step 3"]') as HTMLButtonElement;
    act(() => {
      continueBtn.click();
    });

    expect(localStorage.getItem('sc_hydration_goal')).toBeNull();
    expect(localStorage.getItem('sc_enable_reminders')).toBe('true');
    expect(mockPush).toHaveBeenCalledWith('/onboarding/step-3');
  });

  it('OnboardingStep2 persists an explicitly selected hydration goal and navigates cleanly', async () => {
    mount(React.createElement(OnboardingStep2));
    await waitForText(container, 'Step 2 of 3');

    const goal25Btn = container.querySelector(
      'button[aria-label="Select 2.5 litres per day hydration goal"]',
    ) as HTMLButtonElement;
    expect(goal25Btn).not.toBeNull();
    expect(goal25Btn.getAttribute('aria-pressed')).toBe('false');

    act(() => {
      goal25Btn.click();
    });
    expect(goal25Btn.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('2.5 L/day');

    const remindersCheckbox = container.querySelector('#reminders-toggle') as HTMLInputElement;
    act(() => {
      remindersCheckbox.click();
    });

    const continueBtn = container.querySelector('button[aria-label*="continue to step 3"]') as HTMLButtonElement;
    act(() => {
      continueBtn.click();
    });

    expect(localStorage.getItem('sc_hydration_goal')).toBe('2.5');
    expect(localStorage.getItem('sc_enable_reminders')).toBe('false');
    expect(mockPush).toHaveBeenCalledWith('/onboarding/step-3');
  });

  it('OnboardingStep2 preserves an existing saved hydration goal without overwriting it and supports Back/Skip/Clear', async () => {
    localStorage.setItem('sc_hydration_goal', '2.2');
    mount(React.createElement(OnboardingStep2));
    await waitForText(container, '2.2 L/day');

    // Continuing without modifying keeps existing 2.2 intact
    const continueBtn = container.querySelector('button[aria-label*="continue to step 3"]') as HTMLButtonElement;
    act(() => {
      continueBtn.click();
    });
    expect(localStorage.getItem('sc_hydration_goal')).toBe('2.2');

    // Explicit Back navigation works
    const backBtn = container.querySelector('button[aria-label="Go back to step 1 of 3"]') as HTMLButtonElement;
    act(() => {
      backBtn.click();
    });
    expect(mockPush).toHaveBeenCalledWith('/onboarding/step-1');

    // Explicit Clear removes saved goal on Continue
    const clearBtn = container.querySelector('button[aria-label="Clear selected hydration goal"]') as HTMLButtonElement;
    expect(clearBtn).not.toBeNull();
    act(() => {
      clearBtn.click();
    });
    expect(container.textContent).toContain('Not set');
    act(() => {
      continueBtn.click();
    });
    expect(localStorage.getItem('sc_hydration_goal')).toBeNull();

    // Skip navigation works
    const skipBtn = container.querySelector('button[aria-label*="Skip all onboarding steps"]') as HTMLButtonElement;
    act(() => {
      skipBtn.click();
    });
    expect(localStorage.getItem('sc_show_celebration')).toBe('true');
    expect(mockPush).toHaveBeenCalledWith('/dashboard');
  });

  it('OnboardingStep2 hydrates an existing saved hydration goal from SSR without mismatch warnings', async () => {
    let serverHtml = '';
    vi.stubGlobal('window', undefined);
    try {
      serverHtml = renderToString(React.createElement(OnboardingStep2));
    } finally {
      vi.unstubAllGlobals();
    }
    mockAuthenticatedFetch();

    expect(serverHtml).toContain('Loading your profile');
    container.innerHTML = serverHtml;
    localStorage.setItem('sc_hydration_goal', '2.2');

    const recoverableErrors: unknown[] = [];
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let root!: Root;
    act(() => {
      root = hydrateRoot(container, React.createElement(OnboardingStep2), {
        onRecoverableError: (err) => recoverableErrors.push(err),
      });
    });
    roots.push(root);

    await waitForText(container, '2.2 L/day');

    expect(recoverableErrors).toHaveLength(0);
    const hydrationErrors = consoleErrorSpy.mock.calls
      .map((args) => args.map(String).join(' '))
      .filter((msg) => /hydrat|did not match|mismatch/i.test(msg));
    expect(hydrationErrors).toHaveLength(0);
    expect(container.querySelector('button[aria-label="Clear selected hydration goal"]')).not.toBeNull();

    const continueBtn = container.querySelector('button[aria-label*="continue to step 3"]') as HTMLButtonElement;
    act(() => {
      continueBtn.click();
    });
    expect(localStorage.getItem('sc_hydration_goal')).toBe('2.2');
  });

  it('LogPage Hydration tab replaces crisis-prevention claim with healthcare-team guidance copy', async () => {
    mount(React.createElement(LogPage));
    await waitForText(container, 'Hydration');

    const hydrationTab = Array.from(container.querySelectorAll('button[role="tab"]')).find(
      (b) => b.textContent?.trim() === 'Hydration',
    ) as HTMLButtonElement;
    expect(hydrationTab).toBeDefined();

    act(() => {
      hydrationTab.click();
    });

    const text = container.textContent ?? '';
    expect(text).not.toContain('Staying hydrated is key to preventing crises.');
    expect(text).toContain('Track your fluid intake and follow the hydration guidance provided by your healthcare team.');
  });
});
