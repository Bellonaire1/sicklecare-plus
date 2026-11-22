import { getPendingHealthLogs, removePendingHealthLog, HealthLogType } from './healthLogs';

export interface SyncResult {
  synced: number;
  failed: number;
  offline: boolean;
  unauthorized: boolean;
  skippedUnowned?: number;
}

export const SYNC_RESULT_EVENT = 'sicklecare:pending-sync-changed';

const SYNC_ENDPOINTS: Record<'CRISIS_LOG' | 'SYMPTOM_LOG' | 'HYDRATION_LOG', string> = {
  CRISIS_LOG: '/api/crisis-logs',
  SYMPTOM_LOG: '/api/symptom-logs',
  HYDRATION_LOG: '/api/hydration-logs',
};

export function getSyncEndpointForEntry(entry: { type: HealthLogType; payload?: Record<string, unknown> }): string | null {
  if (entry.type === 'MEDICATION_LOG') {
    const medId = entry.payload?.medicationId;
    if (typeof medId === 'string' && medId.trim().length > 0) {
      return `/api/medications/${encodeURIComponent(medId.trim())}/log`;
    }
    return null;
  }
  return SYNC_ENDPOINTS[entry.type] || null;
}

/**
 * Entries currently being POSTed by the UI layer (the log form) are claimed in
 * memory so a background flush never duplicates them. The claim lives only for
 * the lifetime of the request; a page reload clears it, which is safe because
 * an in-flight manual POST dies with the tab.
 */
const claimedIds = new Set<string>();

export function claimPendingSync(id: string) {
  claimedIds.add(id);
}

export function releasePendingSync(id: string) {
  claimedIds.delete(id);
}

let inFlight: Promise<SyncResult> | null = null;

function isOnline() {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

/**
 * Flushes pending health logs owned by the authenticated warrior to their API endpoint, oldest first.
 * Authoritatively verifies session identity via /api/auth/me before uploading ANY queued record.
 * Never uploads legacy unowned records or records belonging to another warrior.
 */
export function syncPendingLogs(targetUserId?: string): Promise<SyncResult> {
  if (inFlight) return inFlight;
  inFlight = doSync(targetUserId).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function doSync(targetUserId?: string): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, failed: 0, offline: false, unauthorized: false, skippedUnowned: 0 };

  if (!isOnline()) {
    result.offline = true;
    return result;
  }

  // Authoritatively establish the current authenticated user from the server
  let authenticatedUserId: string | null = null;
  let authRes: Response;
  try {
    authRes = await fetch('/api/auth/me');
  } catch {
    result.offline = true;
    return result;
  }

  if (!authRes.ok) {
    if (authRes.status === 401) {
      result.unauthorized = true;
    } else {
      result.failed += 1;
    }
    return result;
  }

  try {
    const authUser = await authRes.json();
    if (typeof authUser?.id === 'string' && authUser.id.trim().length > 0) {
      authenticatedUserId = authUser.id.trim();
    }
  } catch {
    // Malformed JSON response
    result.failed += 1;
    return result;
  }

  // Fail closed if session cannot be authoritatively verified
  if (!authenticatedUserId) {
    result.unauthorized = true;
    return result;
  }

  // If a targetUserId was explicitly passed, verify it matches the active session
  if (targetUserId && targetUserId !== authenticatedUserId) {
    result.unauthorized = true;
    return result;
  }

  // IndexedDB getAll() iterates by key (the id), not insertion order, and ids
  // embed a random suffix — sort by creation time so logs flush chronologically.
  const entries = (await getPendingHealthLogs().catch(() => [])).sort(
    (a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id),
  );

  for (const entry of entries) {
    if (claimedIds.has(entry.id)) {
      // The log form is POSTing this entry right now — never duplicate it.
      continue;
    }

    // Safety Guard 1: Legacy records with no owner must NEVER be uploaded automatically
    if (!entry.ownerId) {
      result.skippedUnowned = (result.skippedUnowned || 0) + 1;
      continue;
    }

    // Safety Guard 2: Never submit Warrior A's records using Warrior B's session
    if (entry.ownerId !== authenticatedUserId) {
      result.skippedUnowned = (result.skippedUnowned || 0) + 1;
      continue;
    }

    const endpoint = getSyncEndpointForEntry(entry);
    if (!endpoint) {
      result.failed += 1;
      continue;
    }

    try {
      const payloadToSend =
        entry.type === 'MEDICATION_LOG'
          ? {
              ...entry.payload,
              clientLogId: (entry.payload?.clientLogId as string) || entry.id,
            }
          : entry.payload;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadToSend),
      });

      if (res.ok) {
        await removePendingHealthLog(entry.id);
        result.synced += 1;
        continue;
      }

      if (res.status === 401) {
        // Session expired mid-batch — stop immediately.
        result.unauthorized = true;
        result.failed += 1;
        break;
      }

      result.failed += 1;
    } catch {
      // Network dropped mid-batch. Stop; the next trigger will retry.
      result.offline = true;
      break;
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<SyncResult>(SYNC_RESULT_EVENT, { detail: result }));
  }
  return result;
}

export interface BackgroundSyncOptions {
  intervalMs?: number;
  onResult?: (result: SyncResult) => void;
  userId?: string;
}

/**
 * Registers the automatic background sync triggers and returns a cleanup function.
 * Called once from SyncManager (mounted inside the authed dashboard layout).
 */
export function startBackgroundSync(options: BackgroundSyncOptions = {}): () => void {
  const { intervalMs = 30000, onResult, userId } = options;

  const run = () => {
    syncPendingLogs(userId)
      .then((result) => onResult?.(result))
      .catch(() => {
        // Sync is best-effort; failures are surfaced via the SyncResult event.
      });
  };

  const handleOnline = () => run();
  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') run();
  };
  const handlePageShow = () => run();

  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pageshow', handlePageShow);
  const timer = window.setInterval(run, intervalMs);

  if (isOnline()) run();

  return () => {
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pageshow', handlePageShow);
    window.clearInterval(timer);
  };
}
