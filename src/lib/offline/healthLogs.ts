import { getDB } from './db';

export type HealthLogType = 'CRISIS_LOG' | 'SYMPTOM_LOG' | 'HYDRATION_LOG' | 'MEDICATION_LOG';

export interface PendingHealthLog {
  id: string;
  type: HealthLogType;
  ownerId?: string;
  payload: Record<string, unknown>;
  timestamp: number;
}

export const ACTIVE_USER_ID_KEY = 'sc_active_user_id';

/**
 * Returns the currently active authenticated warrior ID from local storage.
 * Used as a client-side offline context when logging while disconnected.
 */
export function getActiveUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_USER_ID_KEY);
  } catch {
    return null;
  }
}

/**
 * Sets or clears the active warrior ID upon login, profile fetch, or sign-out.
 */
export function setActiveUserId(userId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (userId) {
      localStorage.setItem(ACTIVE_USER_ID_KEY, userId);
    } else {
      localStorage.removeItem(ACTIVE_USER_ID_KEY);
    }
  } catch {
    // ignore storage access issues
  }
}

function isHealthLogType(type: string): type is HealthLogType {
  return (
    type === 'CRISIS_LOG' ||
    type === 'SYMPTOM_LOG' ||
    type === 'HYDRATION_LOG' ||
    type === 'MEDICATION_LOG'
  );
}

let lastTimestamp = 0;

/**
 * Entries created within the same millisecond would otherwise share a
 * Date.now() timestamp and lose their creation order when the sync queue is
 * flushed. Returning strictly increasing values keeps append-only logs in
 * FIFO order even on fast sequential writes.
 */
function nextTimestamp(): number {
  const now = Date.now();
  if (now > lastTimestamp) {
    lastTimestamp = now;
  } else {
    lastTimestamp += 1;
  }
  return lastTimestamp;
}

/**
 * Generates a cryptographically random, collision-resistant event ID for new offline logs.
 * Uses Web Crypto randomUUID() with a timestamp prefix to maintain chronological sorting
 * while ensuring cryptographic randomness per security rules.
 * Fails closed if secure Web Crypto randomness is unavailable.
 */
export function generateSecureEventId(type: HealthLogType, timestamp: number): string {
  const prefix = type.toLowerCase();
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return `${prefix}_${timestamp}_${globalThis.crypto.randomUUID()}`;
  }
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${prefix}_${timestamp}_${hex}`;
  }
  throw new Error('Cryptographically secure randomness is unavailable in this environment');
}

/**
 * Offline-first write: the entry is stored locally before any network call,
 * so a crisis/symptom/hydration log can be recorded without connectivity.
 * Attaches the authenticated ownerId to prevent cross-account replay attacks.
 */
export async function savePendingHealthLog(
  type: HealthLogType,
  payload: Record<string, unknown>,
  ownerId?: string
): Promise<PendingHealthLog> {
  const resolvedOwnerId = ownerId?.trim() || getActiveUserId()?.trim() || undefined;
  if (!resolvedOwnerId) {
    throw new Error('Authenticated warrior identity is required to save an offline health log');
  }

  const timestamp = nextTimestamp();
  const entry: PendingHealthLog = {
    id: generateSecureEventId(type, timestamp),
    type,
    ownerId: resolvedOwnerId,
    payload,
    timestamp,
  };

  const db = await getDB();
  if (db) {
    await db.put('syncQueue', entry);
  }
  return entry;
}

export async function removePendingHealthLog(id: string) {
  const db = await getDB();
  if (db) {
    await db.delete('syncQueue', id);
  }
}

/**
 * Retrieves all pending health logs in the queue.
 * If ownerId is provided, filters strictly for logs owned by that warrior.
 */
export async function getPendingHealthLogs(ownerId?: string): Promise<PendingHealthLog[]> {
  const db = await getDB();
  if (!db) return [];
  const all = await db.getAll('syncQueue');
  const valid = all.filter((entry) => isHealthLogType(entry.type)) as PendingHealthLog[];
  if (ownerId) {
    return valid.filter((entry) => entry.ownerId === ownerId);
  }
  return valid;
}

/**
 * Clears pending offline health logs from IndexedDB.
 * If warriorId is provided, ONLY deletes logs owned by that specific warrior.
 * Returns honest status reporting whether cleanup succeeded.
 */
export async function clearLocalHealthLogs(
  warriorId?: string
): Promise<{ success: boolean; clearedCount: number; error?: string }> {
  try {
    const db = await getDB();
    if (!db) {
      return { success: true, clearedCount: 0 };
    }

    if (!warriorId) {
      // General purge if no user specified
      const all = await db.getAll('syncQueue');
      await db.clear('syncQueue');
      return { success: true, clearedCount: all.length };
    }

    // Owner-scoped removal: delete only the specific warrior's records
    const all = await db.getAll('syncQueue');
    const userLogs = all.filter((entry) => entry.ownerId === warriorId);
    for (const log of userLogs) {
      await db.delete('syncQueue', log.id);
    }
    return { success: true, clearedCount: userLogs.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to clear local health logs';
    return { success: false, clearedCount: 0, error: message };
  }
}

/**
 * Returns the count of pending health logs owned by a specific warrior.
 */
export async function countPendingHealthLogs(warriorId?: string): Promise<number> {
  try {
    const logs = await getPendingHealthLogs(warriorId);
    return logs.length;
  } catch {
    return 0;
  }
}
