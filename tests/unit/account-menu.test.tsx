import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

const pushMock = vi.hoisted(() => vi.fn());
const clearLocalMedicalIdMock = vi.hoisted(() => vi.fn());
const setActiveUserIdMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('@/lib/offline/medicalId', () => ({
  clearLocalMedicalId: clearLocalMedicalIdMock,
}));

vi.mock('@/lib/offline/healthLogs', () => ({
  setActiveUserId: setActiveUserIdMock,
}));

import AccountMenu from '@/components/AccountMenu';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('shared authenticated account menu', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    clearLocalMedicalIdMock.mockResolvedValue({ success: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('provides one avatar entry point with Profile and Sign Out only', async () => {
    await act(async () => {
      root.render(React.createElement(AccountMenu, { userId: 'warrior-1', name: 'Amara Kanu' }));
    });

    expect(container.querySelectorAll('.account-menu-trigger')).toHaveLength(1);
    expect(container.textContent).not.toContain('Billing');
    expect(container.textContent).not.toContain('Settings');

    await act(async () => {
      (container.querySelector('.account-menu-trigger') as HTMLButtonElement).click();
    });

    expect(container.querySelector('a[href="/dashboard/profile"]')?.textContent).toContain('My Profile');
    expect(container.textContent).toContain('Sign Out');
  });

  it('securely clears local identity and routes to auth on Sign Out', async () => {
    await act(async () => {
      root.render(React.createElement(AccountMenu, { userId: 'warrior-1', name: 'Amara Kanu' }));
    });
    await act(async () => {
      (container.querySelector('.account-menu-trigger') as HTMLButtonElement).click();
    });

    await act(async () => {
      (Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Sign Out') as HTMLButtonElement).click();
    });

    expect(setActiveUserIdMock).toHaveBeenCalledWith(null);
    expect(clearLocalMedicalIdMock).toHaveBeenCalledWith('warrior-1');
    expect(fetch).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' });
    expect(pushMock).toHaveBeenCalledWith('/auth');
  });
});
