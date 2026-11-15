import { getDB } from './db';

export type HealthLogType = 'CRISIS_LOG' | 'SYMPTOM_LOG' | 'HYDRATION_LOG';

export interface PendingHealthLog {
  id: string;
  type: HealthLogType;
  payload: Record<string, unknown>;
  timestamp: number;
}

function isHealthLogType(type: string): type is HealthLogType {
  return type === 'CRISIS_LOG' || type === 'SYMPTOM_LOG' || type === 'HYDRATION_LOG';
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
 * Offline-first write: the entry is stored locally before any network call,
 * so a crisis/symptom/hydration log can be recorded without connectivity.
 * The caller then attempts to POST it and removes it on success.
 */
export async function savePendingHealthLog(type: HealthLogType, payload: Record<string, unknown>): Promise<PendingHealthLog> {
  const timestamp = nextTimestamp();
  const entry: PendingHealthLog = {
    id: `${type.toLowerCase()}_${timestamp}_${Math.random().toString(36).slice(2, 8)}`,
    type,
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

export async function getPendingHealthLogs(): Promise<PendingHealthLog[]> {
  const db = await getDB();
  if (!db) return [];
  const all = await db.getAll('syncQueue');
  return all.filter((entry) => isHealthLogType(entry.type)) as PendingHealthLog[];
}
