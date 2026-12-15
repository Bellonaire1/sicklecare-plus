import 'fake-indexeddb/auto';
import { describe, expect, it, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import LogPage from '@/app/dashboard/log/page';
import { savePendingHealthLog, setActiveUserId } from '@/lib/offline/healthLogs';

const { router } = vi.hoisted(() => ({ router: { push: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Health Log history availability', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });
  it('shows verified local and available server logs when one history endpoint fails', async () => {
    setActiveUserId('history-test-user');
    await savePendingHealthLog('HYDRATION_LOG', { amountMl: 250 }, 'history-test-user');
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
      if (url === '/api/auth/me') return Promise.resolve(new Response(JSON.stringify({ id: 'history-test-user', role: 'WARRIOR' }), { status: 200 }));
      if (url === '/api/crisis-logs') return Promise.reject(new Error('Network unavailable'));
      if (url === '/api/symptom-logs') return Promise.resolve(new Response(JSON.stringify([{ id: 'sym-1', symptom: 'Headache', severity: 4 }]), { status: 200 }));
      return Promise.resolve(new Response(JSON.stringify([]), { status: 200 }));
    }));
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(React.createElement(LogPage)));
    for (let attempt = 0; attempt < 30 && !container.textContent?.includes('Some recent logs could not be loaded'); attempt++) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    }
    expect(container.textContent).toContain('Some recent logs could not be loaded');
    expect(container.textContent).toContain('250 ml');
    expect(container.textContent).toContain('Headache');
    expect(container.textContent).not.toContain('Nothing logged yet.');
    await act(async () => root.unmount());
  });

});
