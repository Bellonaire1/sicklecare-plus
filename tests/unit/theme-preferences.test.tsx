import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import ThemePreferences, { ThemeInitializer, THEME_STORAGE_KEY } from '@/components/ThemePreferences';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('SickleCare+ appearance preferences', () => {
  let container: HTMLDivElement;
  let systemDark = false;
  const handlers: { change?: (event: MediaQueryListEvent) => void } = {};
  let root: ReturnType<typeof createRoot>;
  let originalMatchMedia: typeof window.matchMedia;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.removeAttribute('data-sc-theme');
    document.documentElement.removeAttribute('data-sc-effective');
    systemDark = false;
    delete handlers.change;
    originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation(() => ({
      get matches() { return systemDark; },
      addEventListener: (_: string, callback: (event: MediaQueryListEvent) => void) => { handlers.change = callback; },
      removeEventListener: () => { delete handlers.change; },
    })) as typeof window.matchMedia;
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    window.matchMedia = originalMatchMedia;
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.removeAttribute('data-sc-theme');
    document.documentElement.removeAttribute('data-sc-effective');
    container.remove();
    vi.restoreAllMocks();
  });

  it('uses OS preference by default and tracks OS changes', async () => {
    await act(async () => root.render(<ThemeInitializer />));
    expect(document.documentElement.getAttribute('data-sc-theme')).toBe('system');
    expect(document.documentElement.getAttribute('data-sc-effective')).toBe('light');
    systemDark = true;
    await act(async () => handlers.change?.({ matches: true } as MediaQueryListEvent));
    expect(document.documentElement.getAttribute('data-sc-effective')).toBe('dark');
  });

  it('saves explicit dark and light choices', async () => {
    await act(async () => root.render(<><ThemeInitializer /><ThemePreferences /></>));
    const select = container.querySelector('select') as HTMLSelectElement;
    expect(select?.value).toBe('system');
    await act(async () => {
      select.value = 'dark';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.getAttribute('data-sc-effective')).toBe('dark');
    await act(async () => {
      select.value = 'light';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.getAttribute('data-sc-effective')).toBe('light');
  });

  it('provides one accessible icon toggle in the compact public control', async () => {
    await act(async () => root.render(<ThemePreferences variant="compact" />));
    const toggle = container.querySelector('.sc-theme-toggle') as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute('aria-label')).toBe('Switch to dark mode');
    await act(async () => {
      toggle.click();
    });
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.getAttribute('data-sc-effective')).toBe('dark');
    expect(toggle.getAttribute('aria-label')).toBe('Switch to light mode');
  });

  it('renders when matchMedia is unavailable', async () => {
    window.matchMedia = undefined as unknown as typeof window.matchMedia;

    await act(async () => root.render(<ThemePreferences />));

    expect(container.querySelector('#sc-theme-select')).not.toBeNull();
    expect((container.querySelector('#sc-theme-select') as HTMLSelectElement).value).toBe('system');
  });
});
