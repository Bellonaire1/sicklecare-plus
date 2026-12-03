'use client';

import { useEffect, useSyncExternalStore } from 'react';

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
  useEffect(() => {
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

export default function ThemePreferences({ variant = 'profile' }: { variant?: 'profile' | 'compact' }) {
  const preference = useSyncExternalStore<ThemePreference>(
    subscribeThemePreference,
    resolvePreference,
    () => 'system'
  );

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
      <label htmlFor={compact ? 'sc-theme-select-compact' : 'sc-theme-select'}>
        {compact ? 'Appearance' : 'Theme'}
      </label>
      <select
        id={compact ? 'sc-theme-select-compact' : 'sc-theme-select'}
        aria-label="Appearance theme"
        value={preference}
        onChange={(event) => update(event.target.value as ThemePreference)}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </section>
  );
}
