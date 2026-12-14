export type WelcomeTourStatus = 'completed' | 'skipped';

const WELCOME_TOUR_KEY_PREFIX = 'sicklecare:welcome-tour:';
export const WELCOME_TOUR_REPLAY_EVENT = 'sicklecare:replay-welcome-tour';

function storageKey(userId: string): string {
  return `${WELCOME_TOUR_KEY_PREFIX}${userId}`;
}

export function getWelcomeTourStatus(userId: string): WelcomeTourStatus | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const value = localStorage.getItem(storageKey(userId));
    return value === 'completed' || value === 'skipped' ? value : null;
  } catch {
    return null;
  }
}

export function setWelcomeTourStatus(userId: string, status: WelcomeTourStatus): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    localStorage.setItem(storageKey(userId), status);
    return localStorage.getItem(storageKey(userId)) === status;
  } catch {
    return false;
  }
}

export function resetWelcomeTour(userId: string): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    localStorage.removeItem(storageKey(userId));
    return localStorage.getItem(storageKey(userId)) === null;
  } catch {
    return false;
  }
}

export function requestWelcomeTourReplay(userId: string): boolean {
  if (!resetWelcomeTour(userId)) return false;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WELCOME_TOUR_REPLAY_EVENT, { detail: { userId } }));
  }
  return true;
}
