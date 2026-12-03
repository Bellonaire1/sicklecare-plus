import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import BottomNav from '@/components/BottomNav';

let currentPathname = '/dashboard';

vi.mock('next/navigation', () => ({
  usePathname: () => currentPathname,
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('BottomNav Component', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    currentPathname = '/dashboard';
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    if (container.parentNode) {
      document.body.removeChild(container);
    }
    vi.clearAllMocks();
  });

  it('renders the four primary navigation items for WARRIOR role', async () => {
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'WARRIOR' }));
    });

    const links = Array.from(container.querySelectorAll('a.nav-item'));
    expect(links).toHaveLength(4);

    const labels = links.map((l) => l.querySelector('.nav-item-label')?.textContent?.trim());
    expect(labels).toEqual(['Home', 'Log', 'Meds', 'AI Chat']);

    const hrefs = links.map((l) => l.getAttribute('href'));
    expect(hrefs).toEqual([
      '/dashboard',
      '/dashboard/log',
      '/dashboard/medications',
      '/dashboard/chat',
    ]);
    expect(labels).not.toContain('Profile');
  });

  it('keeps Profile out of the dock so it can remain a header action', async () => {
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'WARRIOR' }));
    });

    expect(container.querySelector('a[href="/dashboard/profile"]')).toBeNull();
    expect(container.querySelectorAll('a.nav-item')).toHaveLength(4);
  });

  it('renders only permitted destinations for CAREGIVER role (no Meds or Log)', async () => {
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'CAREGIVER' }));
    });

    const links = Array.from(container.querySelectorAll('a.nav-item'));
    expect(links).toHaveLength(2);

    const labels = links.map((l) => l.querySelector('.nav-item-label')?.textContent?.trim());
    expect(labels).toEqual(['Home', 'AI Chat']);
    expect(labels).not.toContain('Meds');
    expect(labels).not.toContain('Log');
  });

  it('renders only permitted destinations for PROVIDER role (no Meds or Log)', async () => {
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'PROVIDER' }));
    });

    const links = Array.from(container.querySelectorAll('a.nav-item'));
    expect(links).toHaveLength(2);

    const labels = links.map((l) => l.querySelector('.nav-item-label')?.textContent?.trim());
    expect(labels).toEqual(['Home', 'AI Chat']);
    expect(labels).not.toContain('Meds');
    expect(labels).not.toContain('Log');
  });

  it('renders proper SVG icons with aria-hidden for each item', async () => {
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'WARRIOR' }));
    });

    const links = Array.from(container.querySelectorAll('a.nav-item'));
    for (const link of links) {
      const svg = link.querySelector('svg.nav-item-icon');
      expect(svg).toBeDefined();
      expect(svg?.getAttribute('aria-hidden')).toBe('true');
      expect(svg?.getAttribute('width')).toBe('22');
      expect(svg?.getAttribute('height')).toBe('22');
    }
  });

  it('correctly marks the active tab with aria-current="page" and nav-item--active class', async () => {
    currentPathname = '/dashboard/medications';
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'WARRIOR' }));
    });

    const links = Array.from(container.querySelectorAll('a.nav-item'));
    const medsLink = links.find((l) => l.getAttribute('href') === '/dashboard/medications');
    const homeLink = links.find((l) => l.getAttribute('href') === '/dashboard');
    const chatLink = links.find((l) => l.getAttribute('href') === '/dashboard/chat');

    expect(medsLink?.getAttribute('aria-current')).toBe('page');
    expect(medsLink?.className).toContain('nav-item--active');

    expect(homeLink?.getAttribute('aria-current')).toBeNull();
    expect(homeLink?.className).not.toContain('nav-item--active');

    expect(chatLink?.getAttribute('aria-current')).toBeNull();
    expect(chatLink?.className).not.toContain('nav-item--active');
  });

  it('root /dashboard path only activates Home and not subroutes', async () => {
    currentPathname = '/dashboard';
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'WARRIOR' }));
    });

    const links = Array.from(container.querySelectorAll('a.nav-item'));
    const homeLink = links.find((l) => l.getAttribute('href') === '/dashboard');
    const medsLink = links.find((l) => l.getAttribute('href') === '/dashboard/medications');

    expect(homeLink?.getAttribute('aria-current')).toBe('page');
    expect(homeLink?.className).toContain('nav-item--active');

    expect(medsLink?.getAttribute('aria-current')).toBeNull();
    expect(medsLink?.className).not.toContain('nav-item--active');
  });

  it('nested subroutes activate the parent destination (e.g., /dashboard/chat/session-123)', async () => {
    currentPathname = '/dashboard/chat/session-123';
    await act(async () => {
      root.render(React.createElement(BottomNav, { role: 'WARRIOR' }));
    });

    const links = Array.from(container.querySelectorAll('a.nav-item'));
    const chatLink = links.find((l) => l.getAttribute('href') === '/dashboard/chat');
    expect(chatLink?.getAttribute('aria-current')).toBe('page');
    expect(chatLink?.className).toContain('nav-item--active');
  });
});
