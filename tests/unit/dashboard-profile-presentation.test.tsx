import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, afterEach } from 'vitest';
import ProfilePage from '@/app/dashboard/profile/page';
import AccountReadyNotice from '@/components/CelebrationConfetti';

const { router } = vi.hoisted(() => ({ router: { push: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Dashboard and Profile presentation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem('sc_show_celebration');
  });
  it('acknowledges onboarding without confetti or an overlay', async () => {
    localStorage.setItem('sc_show_celebration', 'true');
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<AccountReadyNotice />));
    expect(container.textContent).toContain('Your account has been created.');
    expect(container.querySelector('canvas')).toBeNull();
    expect(localStorage.getItem('sc_show_celebration')).toBeNull();
    await act(async () => container.querySelector('button')?.click());
    expect(container.textContent).toBe('');
    await act(async () => root.unmount());
  });
  it('shows a recoverable profile error rather than redirecting on server failure', async () => {
    router.push.mockClear();
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'profile-test', name: 'Demo account', email: 'demo@example.com', role: 'PROVIDER', emailVerified: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<ProfilePage />));
    expect(container.textContent).toContain('Profile unavailable');
    expect(router.push).not.toHaveBeenCalled();
    await act(async () => container.querySelector('button')?.click());
    expect(container.textContent).toContain('Demo account');
    expect(container.querySelector('#sc-theme-select')).not.toBeNull();
    await act(async () => root.unmount());
  });
});
