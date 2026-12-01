import { getDB } from './db';

export type HealthLogType = 'CRISIS_LOG' | 'SYMPTOM_LOG' | 'HYDRATION_LOG' | 'MEDICATION_LOG';

export interface PendingHealthLog {
  id: string;
  type: HealthLogType;
  ownerId?: string;
  payload: Record<string, unknown>;
  timestamp: number;
  needsAttention?: boolean;
  attentionReason?: string;
  lastErrorStatus?: number;
  retryCount?: number;
  unknownOutcome?: boolean;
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
 * so a crisis/symptom/hydration/medication log can be recorded without connectivity.
 * Attaches the authenticated ownerId to prevent cross-account replay attacks.
 */
export async function savePendingHealthLog(
  type: HealthLogType,
  payload: Record<string, unknown>,
  ownerId?: string,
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
  if (!db) {
    throw new Error('Offline health log storage is unavailable: this log was not saved.');
  }
  await db.put('syncQueue', entry);
  return entry;
}

export async function removePendingHealthLog(id: string): Promise<void> {
  const db = await getDB();
  if (db) {
    await db.delete('syncQueue', id);
  }
}

/**
 * Owner-scoped dismissal for entries flagged as needing user attention.
 * Refuses to delete records owned by another warrior.
 */
export async function dismissPendingHealthLog(id: string, ownerId: string): Promise<boolean> {
  if (!ownerId) return false;
  const db = await getDB();
  if (!db) return false;
  const entry = (await db.get('syncQueue', id)) as PendingHealthLog | undefined;
  if (!entry || entry.ownerId !== ownerId) return false;
  await db.delete('syncQueue', id);
  return true;
}

/**
 * Marks a queued entry as needing user review (e.g. permanent 400/403/409/422 error
 * or exhausted transient retries). Scoped by ownerId when supplied.
 */
export async function markEntryAttention(
  id: string,
  flag: boolean,
  ownerId?: string,
  statusCode?: number,
  reason?: string,
): Promise<void> {
  const db = await getDB();
  if (!db) return;
  const entry = (await db.get('syncQueue', id)) as PendingHealthLog | undefined;
  if (!entry) return;
  if (ownerId && entry.ownerId !== ownerId) return;

  entry.needsAttention = flag;
  if (flag) {
    entry.unknownOutcome = false;
    if (statusCode !== undefined) entry.lastErrorStatus = statusCode;
    if (reason !== undefined) entry.attentionReason = reason;
  } else {
    delete entry.attentionReason;
    delete entry.lastErrorStatus;
    delete entry.unknownOutcome;
    entry.retryCount = 0;
  }
  await db.put('syncQueue', entry);
}

/**
 * Records whether a queued entry ended in an unconfirmed timeout state (e.g. AbortError)
 * so the UI can distinguish unknown delivery outcome from ordinary pending sync.
 */
export async function markEntryOutcomeUnknown(
  id: string,
  flag: boolean,
  ownerId?: string,
): Promise<void> {
  const db = await getDB();
  if (!db) return;
  const entry = (await db.get('syncQueue', id)) as PendingHealthLog | undefined;
  if (!entry) return;
  if (ownerId && entry.ownerId !== ownerId) return;

  entry.unknownOutcome = flag;
  await db.put('syncQueue', entry);
}

/**
 * Tracks transient retry attempts (408/429/5xx) in IndexedDB so retries remain
 * bounded even across page reloads. Once maxRetries is reached, flags the entry
 * with needsAttention so background sync stops retrying automatically.
 */
export async function recordTransientRetry(
  id: string,
  statusCode: number,
  ownerId?: string,
  maxRetries: number = 3,
): Promise<{ retryCount: number; exhausted: boolean }> {
  const db = await getDB();
  if (!db) return { retryCount: 0, exhausted: false };
  const entry = (await db.get('syncQueue', id)) as PendingHealthLog | undefined;
  if (!entry) return { retryCount: 0, exhausted: false };
  if (ownerId && entry.ownerId !== ownerId) return { retryCount: 0, exhausted: false };

  const nextRetryCount = (entry.retryCount ?? 0) + 1;
  entry.retryCount = nextRetryCount;
  entry.lastErrorStatus = statusCode;

  const exhausted = nextRetryCount >= maxRetries;
  if (exhausted) {
    entry.needsAttention = true;
    entry.attentionReason = `Automatic sync stopped after ${nextRetryCount} temporary server errors (HTTP ${statusCode}). Please review and re-enter if needed.`;
  }

  await db.put('syncQueue', entry);
  return { retryCount: nextRetryCount, exhausted };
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
  warriorId?: string,
): Promise<{ success: boolean; clearedCount: number; error?: string }> {
  try {
    const db = await getDB();
    if (!db) {
      return { success: true, clearedCount: 0 };
    }

    if (!warriorId) {
      const all = await db.getAll('syncQueue');
      await db.clear('syncQueue');
      return { success: true, clearedCount: all.length };
    }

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
