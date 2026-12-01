import {
  getPendingHealthLogs,
  removePendingHealthLog,
  HealthLogType,
  markEntryAttention,
  markEntryOutcomeUnknown,
  recordTransientRetry,
} from './healthLogs';

export const AUTH_TIMEOUT_MS = 8000;
export const SYNC_POST_TIMEOUT_MS = 8000;
export const MAX_TRANSIENT_RETRIES = 3;

export interface SyncResult {
  synced: number;
  failed: number;
  offline: boolean;
  unauthorized: boolean;
  skippedUnowned?: number;
  needsAttention?: number;
  unknownOutcome?: number;
}

export const SYNC_RESULT_EVENT = 'sicklecare:pending-sync-changed';

const SYNC_ENDPOINTS: Record<'CRISIS_LOG' | 'SYMPTOM_LOG' | 'HYDRATION_LOG', string> = {
  CRISIS_LOG: '/api/crisis-logs',
  SYMPTOM_LOG: '/api/symptom-logs',
  HYDRATION_LOG: '/api/hydration-logs',
};

function isTimeoutError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

/**
 * Bounds network requests with both AbortController (to cancel real HTTP work)
 * and a raced timeout rejection so stalled connections or mocks cannot hold
 * the global sync lock indefinitely.
 */
function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = SYNC_POST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      reject(new DOMException('The operation was aborted due to timeout.', 'AbortError'));
    }, timeoutMs);
  });

  const mergedInit: RequestInit = { ...init, signal: controller.signal };

  return Promise.race([fetch(input, mergedInit), timeoutPromise]).finally(() => {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  });
}

async function readJsonWithTimeout(res: Response, timeoutMs: number = AUTH_TIMEOUT_MS): Promise<unknown> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new DOMException('Reading JSON response timed out.', 'AbortError'));
    }, timeoutMs);
  });

  return Promise.race([res.json(), timeoutPromise]).finally(() => {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  });
}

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

export function claimPendingSync(id: string): void {
  claimedIds.add(id);
}

export function releasePendingSync(id: string): void {
  claimedIds.delete(id);
}

let inFlight: Promise<SyncResult> | null = null;

function isOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function isPermanentClientError(status: number): boolean {
  return status === 400 || status === 403 || status === 409 || status === 422;
}

function isRetryableServerOrRateError(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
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
  const result: SyncResult = {
    synced: 0,
    failed: 0,
    offline: false,
    unauthorized: false,
    skippedUnowned: 0,
  };

  if (!isOnline()) {
    result.offline = true;
    return result;
  }

  // Authoritatively establish the current authenticated user from the server
  let authenticatedUserId: string | null = null;
  let authRes: Response;
  try {
    authRes = await fetchWithTimeout('/api/auth/me', {}, AUTH_TIMEOUT_MS);
  } catch (err) {
    result.offline = true;
    if (isTimeoutError(err)) {
      result.unknownOutcome = (result.unknownOutcome || 0) + 1;
    }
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
    const authUser = (await readJsonWithTimeout(authRes, AUTH_TIMEOUT_MS)) as { id?: unknown } | null;
    if (typeof authUser?.id === 'string' && authUser.id.trim().length > 0) {
      authenticatedUserId = authUser.id.trim();
    }
  } catch (err) {
    if (isTimeoutError(err)) {
      result.offline = true;
      result.unknownOutcome = (result.unknownOutcome || 0) + 1;
    } else {
      // Malformed JSON response
      result.failed += 1;
    }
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

    // Safety Guard 3: Entries flagged as needing user attention must not retry indefinitely
    if (entry.needsAttention) {
      result.needsAttention = (result.needsAttention || 0) + 1;
      continue;
    }

    const endpoint = getSyncEndpointForEntry(entry);
    if (!endpoint) {
      await markEntryAttention(
        entry.id,
        true,
        authenticatedUserId,
        undefined,
        'This queued entry is missing required endpoint metadata and could not be synced automatically.',
      );
      result.failed += 1;
      result.needsAttention = (result.needsAttention || 0) + 1;
      continue;
    }

    try {
      // Preserve existing clientLogId across retries and ambiguous timeout outcomes.
      const stableClientLogId =
        typeof entry.payload?.clientLogId === 'string' && entry.payload.clientLogId.trim().length > 0
          ? entry.payload.clientLogId.trim()
          : entry.id;

      const payloadToSend = {
        ...entry.payload,
        clientLogId: stableClientLogId,
      };

      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payloadToSend),
        },
        SYNC_POST_TIMEOUT_MS,
      );

      if (res.ok) {
        await removePendingHealthLog(entry.id);
        result.synced += 1;
        continue;
      }

      if (res.status === 401) {
        // Session expired mid-batch — stop immediately and preserve queued data.
        result.unauthorized = true;
        result.failed += 1;
        break;
      }

      if (isPermanentClientError(res.status)) {
        const reason =
          res.status === 403
            ? 'Permission denied (HTTP 403). Your account cannot submit this entry.'
            : res.status === 409
              ? 'ID conflict detected on server (HTTP 409). Please review your logged entries.'
              : `Server could not accept this entry (HTTP ${res.status}). Please review and re-enter if needed.`;
        await markEntryAttention(entry.id, true, authenticatedUserId, res.status, reason);
        result.failed += 1;
        result.needsAttention = (result.needsAttention || 0) + 1;
        continue;
      }

      if (isRetryableServerOrRateError(res.status)) {
        // Safe to retry only when an explicit idempotency key is sent.
        const hasIdempotencyKey = Boolean(payloadToSend.clientLogId);
        if (hasIdempotencyKey) {
          const retryState = await recordTransientRetry(
            entry.id,
            res.status,
            authenticatedUserId,
            MAX_TRANSIENT_RETRIES,
          );
          if (retryState.exhausted) {
            result.needsAttention = (result.needsAttention || 0) + 1;
          }
        } else {
          await markEntryAttention(
            entry.id,
            true,
            authenticatedUserId,
            res.status,
            `Server returned HTTP ${res.status} without an idempotency key.`,
          );
          result.needsAttention = (result.needsAttention || 0) + 1;
        }
        result.failed += 1;
        continue;
      }

      // Any other unexpected non-ok HTTP status is treated as needing attention rather than looping infinitely.
      await markEntryAttention(
        entry.id,
        true,
        authenticatedUserId,
        res.status,
        `Unexpected server response (HTTP ${res.status}). Please review this entry.`,
      );
      result.failed += 1;
      result.needsAttention = (result.needsAttention || 0) + 1;
    } catch (err) {
      if (isTimeoutError(err)) {
        // Unknown server outcome: retain entry with identical clientLogId for safe idempotent retry.
        await markEntryOutcomeUnknown(entry.id, true, authenticatedUserId).catch(() => {});
        result.unknownOutcome = (result.unknownOutcome || 0) + 1;
        result.offline = true;
      } else {
        // Network dropped mid-batch. Stop; the next trigger will retry with the same ID.
        result.offline = true;
      }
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
