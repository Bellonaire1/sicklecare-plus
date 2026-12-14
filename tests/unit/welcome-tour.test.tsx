import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import WelcomeTour from '@/components/WelcomeTour';
import { getWelcomeTourStatus, resetWelcomeTour, requestWelcomeTourReplay, setWelcomeTourStatus } from '@/lib/welcomeTour';

const route = vi.hoisted(() => ({ pathname: '/dashboard' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('welcome tour', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    route.pathname = '/dashboard';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function renderTour(userId: string): Promise<void> {
    await act(async () => {
      root.render(React.createElement(WelcomeTour, { userId, enabled: true }));
      await Promise.resolve();
    });
  }

  it('shows only for an account without a decision, then supports start, next and back', async () => {
    await renderTour('account-a');
    expect(container.textContent).toContain('Let’s get oriented');

    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Start tour') as HTMLButtonElement).click();
    });
    expect(container.textContent).toContain('Step 1 of 6');

    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Next') as HTMLButtonElement).click();
    });
    expect(container.textContent).toContain('Step 2 of 6');

    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Back') as HTMLButtonElement).click();
    });
    expect(container.textContent).toContain('Step 1 of 6');
  });

  it('persists skip and finish, while replay reset is account-specific', async () => {
    await renderTour('account-a');
    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Skip') as HTMLButtonElement).click();
    });
    expect(getWelcomeTourStatus('account-a')).toBe('skipped');

    await act(async () => {
      root.render(React.createElement(WelcomeTour, { userId: 'account-a', enabled: true }));
      await Promise.resolve();
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    expect(getWelcomeTourStatus('account-b')).toBeNull();
    expect(setWelcomeTourStatus('account-b', 'completed')).toBe(true);
    expect(getWelcomeTourStatus('account-a')).toBe('skipped');
    expect(resetWelcomeTour('account-a')).toBe(true);
    expect(getWelcomeTourStatus('account-a')).toBeNull();
    expect(requestWelcomeTourReplay('account-a')).toBe(true);
    expect(getWelcomeTourStatus('account-a')).toBeNull();
  });

  it('can finish the final step and closes on Escape as a skip', async () => {
    await renderTour('account-a');
    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Start tour') as HTMLButtonElement).click();
    });
    for (let index = 0; index < 5; index += 1) {
      await act(async () => {
        (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Next') as HTMLButtonElement).click();
      });
    }
    expect(container.textContent).toContain('Finish');
    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Finish') as HTMLButtonElement).click();
    });
    expect(getWelcomeTourStatus('account-a')).toBe('completed');

    resetWelcomeTour('account-a');
    await act(async () => {
      root.render(null);
      await Promise.resolve();
    });
    await renderTour('account-a');
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(getWelcomeTourStatus('account-a')).toBe('skipped');
  });
});
