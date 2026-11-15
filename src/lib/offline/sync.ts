import { getPendingHealthLogs, removePendingHealthLog, HealthLogType } from './healthLogs';

export interface SyncResult {
  synced: number;
  failed: number;
  offline: boolean;
  unauthorized: boolean;
}

export const SYNC_RESULT_EVENT = 'sicklecare:pending-sync-changed';

const SYNC_ENDPOINTS: Record<HealthLogType, string> = {
  CRISIS_LOG: '/api/crisis-logs',
  SYMPTOM_LOG: '/api/symptom-logs',
  HYDRATION_LOG: '/api/hydration-logs',
};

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
 * Flushes every pending health log to its API endpoint, oldest first. One
 * background sync at a time: concurrent callers share the running pass rather
 * than double-POSTing. A failed entry stays in the queue for a later retry.
 */
export function syncPendingLogs(): Promise<SyncResult> {
  if (inFlight) return inFlight;
  inFlight = doSync().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function doSync(): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, failed: 0, offline: false, unauthorized: false };

  if (!isOnline()) {
    result.offline = true;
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

    const endpoint = SYNC_ENDPOINTS[entry.type];
    if (!endpoint) {
      result.failed += 1;
      continue;
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry.payload),
      });

      if (res.ok) {
        await removePendingHealthLog(entry.id);
        result.synced += 1;
        continue;
      }

      if (res.status === 401) {
        // Session expired — the rest of the batch would fail too. Keep the
        // queue intact and stop rather than hammering the API pointlessly.
        result.unauthorized = true;
        result.failed += 1;
        break;
      }

      result.failed += 1;
    } catch {
      // Network dropped mid-batch. Stop; the next online/timer/visibility
      // trigger will retry the remaining entries.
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
}

/**
 * Registers the automatic background sync triggers and returns a cleanup
 * function. Called once from SyncManager (mounted only inside the authed
 * dashboard layout, so sync never runs while logged out).
 *
 * Triggers:
 *  - `online`: the main path — connectivity returns, flush immediately.
 *  - `visibilitychange` (becomes visible): catches a reconnect that happened
 *    while the tab was hidden and the `online` event was never observed.
 *  - `pageshow`: returning from the bfcache after a background tab swap.
 *  - periodic timer: last-resort retry for entries rejected by the API.
 */
export function startBackgroundSync(options: BackgroundSyncOptions = {}): () => void {
  const { intervalMs = 30000, onResult } = options;

  const run = () => {
    syncPendingLogs()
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
