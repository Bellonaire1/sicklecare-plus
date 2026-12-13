'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
export const THEME_STORAGE_KEY = 'sicklecare:appearance';

function validPreference(value: string | null): ThemePreference {
  return value === 'dark' || value === 'light' ? value : 'system';
}

export function resolvePreference(): ThemePreference {
  try {
    return validPreference(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function applyThemePreference(preference: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const systemIsDark = typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const effective = preference === 'system' ? (systemIsDark ? 'dark' : 'light') : preference;
  document.documentElement.setAttribute('data-sc-theme', preference);
  document.documentElement.setAttribute('data-sc-effective', effective);
}

/** Keeps the theme aligned with the OS and cross-tab changes. No account data involved. */
export function ThemeInitializer() {
  useLayoutEffect(() => {
    const refresh = () => applyThemePreference(resolvePreference());
    refresh();
    const query = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) refresh();
    };
    query?.addEventListener?.('change', refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      query?.removeEventListener?.('change', refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return null;
}

function subscribeThemePreference(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null) {
      onChange();
    }
  };

  window.addEventListener('storage', onStorage);
  window.addEventListener('sicklecare:appearance-updated', onChange);

  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('sicklecare:appearance-updated', onChange);
  };
}

function resolveEffectiveTheme(): 'light' | 'dark' {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-sc-effective') === 'dark'
    ? 'dark'
    : 'light';
}

function subscribeEffectiveTheme(onChange: () => void): () => void {
  const query = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
  window.addEventListener('sicklecare:appearance-updated', onChange);
  window.addEventListener('storage', onChange);
  query?.addEventListener?.('change', onChange);
  return () => {
    window.removeEventListener('sicklecare:appearance-updated', onChange);
    window.removeEventListener('storage', onChange);
    query?.removeEventListener?.('change', onChange);
  };
}

export default function ThemePreferences({ variant = 'profile' }: { variant?: 'profile' | 'compact' }) {
  const preference = useSyncExternalStore<ThemePreference>(
    subscribeThemePreference,
    resolvePreference,
    () => 'system'
  );
  const effectiveTheme = useSyncExternalStore(subscribeEffectiveTheme, resolveEffectiveTheme, () => 'light');

  const update = (next: ThemePreference) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Even if storage is unavailable, this page still updates appearance.
    }
    applyThemePreference(next);
    window.dispatchEvent(new Event('sicklecare:appearance-updated'));
  };

  const compact = variant === 'compact';

  const switchTheme = () => {
    const effective = document.documentElement.getAttribute('data-sc-effective');
    update(effective === 'dark' ? 'light' : 'dark');
  };

  return (
    <section
      className={`sc-theme-preference${compact ? ' sc-theme-preference--compact' : ''}`}
      aria-label={compact ? 'Appearance' : undefined}
      aria-labelledby={compact ? undefined : 'sc-theme-heading'}
    >
      {!compact && <div>
        <h2 id="sc-theme-heading">Appearance</h2>
        <p>Choose how SickleCare+ looks on this device.</p>
      </div>}
      {compact ? (
        <button
          type="button"
          className="sc-theme-toggle"
          onClick={switchTheme}
          aria-label={effectiveTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={effectiveTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
          </svg>
        </button>
      ) : (
        <>
          <label htmlFor="sc-theme-select">Theme</label>
          <select
            id="sc-theme-select"
            aria-label="Appearance theme"
            value={preference}
            onChange={(event) => update(event.target.value as ThemePreference)}
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </>
      )}
    </section>
  );
}
