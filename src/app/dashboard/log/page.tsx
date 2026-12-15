'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  savePendingHealthLog,
  removePendingHealthLog,
  getPendingHealthLogs,
  markEntryAttention,
  markEntryOutcomeUnknown,
  setActiveUserId,
  HealthLogType,
  PendingHealthLog,
} from '@/lib/offline/healthLogs';
import { claimPendingSync, releasePendingSync, syncPendingLogs, SYNC_RESULT_EVENT } from '@/lib/offline/sync';
import type { SyncResult } from '@/lib/offline/sync';
import ButtonSpinner from '@/components/ButtonSpinner';
import BodyPainMap from '@/components/BodyPainMap';
import '../screens.css';

type LogTab = 'crisis' | 'symptom' | 'hydration';
type SaveOutcome = 'SAVING' | 'FAILED' | 'QUEUED' | 'UNKNOWN' | 'SYNCED' | 'ACTION_REQUIRED';

interface LogItem {
  id: string;
  type: string;
  label: string;
  meta: string;
  badge: string;
  pending: boolean;
  needsAttention?: boolean;
  unknownOutcome?: boolean;
}

const LOG_AUTH_TIMEOUT_MS = 8000;
const LOG_POST_TIMEOUT_MS = 10000;

function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = LOG_POST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      reject(new DOMException('The operation was aborted due to timeout.', 'AbortError'));
    }, timeoutMs);
  });
  return Promise.race([fetch(input, { ...init, signal: controller.signal }), timeoutPromise]).finally(() => {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  });
}

interface CrisisPayload {
  painScore: number;
  bodyLocation: string;
  trigger?: string;
  medicationTaken?: boolean;
  loggedAt: string;
}

interface SymptomPayload {
  symptom: string;
  severity: number;
  notes?: string;
  loggedAt: string;
}

interface HydrationPayload {
  amountMl: number;
  loggedAt: string;
}

function formatPainRegion(region: string): string {
  return region.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function labelForCrisis(crisis: { id?: string; painScore: number; bodyLocation: string }): LogItem {
  const badge = crisis.painScore >= 7 ? 'Severe' : crisis.painScore >= 4 ? 'Moderate' : 'Mild';
  return {
    id: crisis.id ?? `crisis-${crisis.bodyLocation}-${crisis.painScore}`,
    type: 'crisis',
    label: `Crisis — ${crisis.bodyLocation}`,
    meta: `Pain ${crisis.painScore}/10`,
    badge,
    pending: false,
  };
}

export default function LogPage() {
  const router = useRouter();
  const [tab, setTab] = useState<LogTab>('crisis');
  const logTabRefs = useRef<Record<LogTab, HTMLButtonElement | null>>({ crisis: null, symptom: null, hydration: null });
  const [role, setRole] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const verifiedUserIdRef = useRef<string | null>(null);
  const loadGenerationRef = useRef(0);
  const entriesMutationVersionRef = useRef(0);
  const [notice, setNotice] = useState<{ kind: string; text: string } | null>(null);
  const [entries, setEntries] = useState<LogItem[]>([]);
  const [historyStatus, setHistoryStatus] = useState<'loading' | 'ready' | 'incomplete'>('loading');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [highPainAlert, setHighPainAlert] = useState<{ painScore: number; bodyLocation: string; outcome: SaveOutcome } | null>(null);
  const highPainAlertRef = useRef<HTMLDivElement | null>(null);
  const highPainDismissedRef = useRef(false);

  // Crisis form state
  const [painScore, setPainScore] = useState<number | null>(null);
  const [selectedPainRegions, setSelectedPainRegions] = useState<string[]>([]);
  const [otherPainLocation, setOtherPainLocation] = useState('');
  const [trigger, setTrigger] = useState('');
  const [medicationTaken, setMedicationTaken] = useState(false);

  // Symptom form state
  const [symptom, setSymptom] = useState('');
  const [symptomSeverity, setSymptomSeverity] = useState(5);
  const [symptomNotes, setSymptomNotes] = useState('');

  // Hydration form state
  const [amountMl, setAmountMl] = useState('');

  const handleLogTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentTab: LogTab) => {
    const tabs: LogTab[] = ['crisis', 'symptom', 'hydration'];
    const currentIndex = tabs.indexOf(currentTab);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex !== null) {
      event.preventDefault();
      const nextTab = tabs[nextIndex];
      setTab(nextTab);
      logTabRefs.current[nextTab]?.focus();
    }
  };

  const bodyLocation = [
    ...selectedPainRegions.map(formatPainRegion),
    ...(otherPainLocation.trim() ? [`Other: ${otherPainLocation.trim()}`] : []),
  ].join(', ');

  const pendingToItem = useCallback((p: PendingHealthLog): LogItem => {
    const payload = p.payload as { bodyLocation?: string; painScore?: number; symptom?: string; severity?: number; amountMl?: number };
    const baseMeta =
      p.type === 'CRISIS_LOG'
        ? `Pain ${payload.painScore ?? '?'}/10`
        : p.type === 'SYMPTOM_LOG'
          ? `Severity ${payload.severity ?? '?'}/10`
          : `${payload.amountMl ?? '?'} ml`;
    const needsAttention = Boolean(p.needsAttention);
    const unknownOutcome = Boolean(p.unknownOutcome) && !needsAttention;
    return {
      id: p.id,
      type: p.type,
      label: p.type === 'CRISIS_LOG' ? `Crisis — ${payload.bodyLocation ?? ''}` : p.type === 'SYMPTOM_LOG' ? `Symptom — ${payload.symptom ?? ''}` : 'Hydration',
      meta: needsAttention
        ? `${baseMeta} — ${p.attentionReason ?? 'Action required: could not sync automatically.'}`
        : unknownOutcome
          ? `${baseMeta} — Request timed out — check your logs before retrying`
          : baseMeta,
      badge: needsAttention ? 'Needs attention' : unknownOutcome ? 'Outcome unconfirmed' : 'Pending sync',
      pending: true,
      needsAttention,
      unknownOutcome,
    };
  }, []);

  const buildEntries = useCallback(async (ownerId: string): Promise<{ items: LogItem[]; incomplete: boolean }> => {
    // SECURITY & PRIVACY: Only query pending logs if a verified authenticated userId is provided.
    // If auth is loading, unverified, or expired, do NOT query getPendingHealthLogs(undefined)
    // as that would disclose other users' pending records stored on this device.
    if (!ownerId || verifiedUserIdRef.current !== ownerId) return { items: [], incomplete: true };
    const responses = await Promise.allSettled([
      fetchWithTimeout('/api/crisis-logs', {}, LOG_AUTH_TIMEOUT_MS),
      fetchWithTimeout('/api/symptom-logs', {}, LOG_AUTH_TIMEOUT_MS),
      fetchWithTimeout('/api/hydration-logs', {}, LOG_AUTH_TIMEOUT_MS),
    ]);
    if (responses.some((r) => r.status === 'fulfilled' && r.value.status === 401)) throw new Error('AUTH_EXPIRED');
    if (verifiedUserIdRef.current !== ownerId) return { items: [], incomplete: true };
    const results = await Promise.allSettled([
      getPendingHealthLogs(ownerId),
      ...responses.map((r) => {
        if (r.status === 'rejected' || !r.value.ok) return Promise.reject(new Error('History unavailable'));
        return r.value.json().then((data: unknown) => {
          if (!Array.isArray(data)) throw new Error('Invalid history response');
          return data;
        });
      }),
    ]);
    if (verifiedUserIdRef.current !== ownerId) return { items: [], incomplete: true };
    const [pending, serverCrisis, serverSymptom, serverHydration] = results.map((r) => r.status === 'fulfilled' ? r.value : []);
    const incomplete = results.some((r) => r.status === 'rejected');

    const serverItems: LogItem[] = [];
    if (Array.isArray(serverCrisis)) serverItems.push(...serverCrisis.map(labelForCrisis));
    if (Array.isArray(serverSymptom)) {
      serverItems.push(
        ...serverSymptom.map((s: { id: string; symptom: string; severity: number }) => ({
          id: s.id,
          type: 'SYMPTOM_LOG' as const,
          label: `Symptom — ${s.symptom}`,
          meta: `Severity ${s.severity}/10`,
          badge: 'Logged',
          pending: false,
        })),
      );
    }
    if (Array.isArray(serverHydration)) {
      serverItems.push(
        ...serverHydration.map((h: { id: string; amountMl: number }) => ({
          id: h.id,
          type: 'HYDRATION_LOG' as const,
          label: 'Hydration',
          meta: `${h.amountMl} ml`,
          badge: 'Logged',
          pending: false,
        })),
      );
    }

    return { items: [...pending.map(pendingToItem), ...serverItems], incomplete };
  }, [pendingToItem]);

  useEffect(() => {
    let isSubscribed = true;
    const loadGeneration = ++loadGenerationRef.current;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('tab');
    const requestedTab: LogTab | null = requested === 'symptom' || requested === 'hydration' || requested === 'crisis' ? requested : null;

    fetchWithTimeout('/api/auth/me', {}, LOG_AUTH_TIMEOUT_MS)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isSubscribed) return;
        if (!data || typeof data.id !== 'string' || !data.id.trim()) {
          verifiedUserIdRef.current = null;
          setUserId(null);
          setEntries([]);
          router.push('/auth?mode=login');
          return;
        }
        if (!isSubscribed || loadGenerationRef.current !== loadGeneration) return;
        if (requestedTab) setTab(requestedTab);
        setRole(data.role);
        setUserId(data.id);
        verifiedUserIdRef.current = data.id;
        setActiveUserId(data.id);

        // Fetch logs only after verified identity is established
        const initialEntriesVersion = entriesMutationVersionRef.current;
        buildEntries(data.id)
          .then(({ items, incomplete }) => {
            if (
              isSubscribed &&
              loadGenerationRef.current === loadGeneration &&
              verifiedUserIdRef.current === data.id &&
              entriesMutationVersionRef.current === initialEntriesVersion
            ) {
              setEntries(items);
            }
            if (isSubscribed && loadGenerationRef.current === loadGeneration && verifiedUserIdRef.current === data.id) {
              setHistoryStatus(incomplete ? 'incomplete' : 'ready');
            }
          })
          .catch((error: unknown) => {
            if (error instanceof Error && error.message === 'AUTH_EXPIRED' && isSubscribed) {
              verifiedUserIdRef.current = null;
              setUserId(null);
              setEntries([]);
              setActiveUserId(null);
              router.push('/auth?mode=login');
            }
            if (isSubscribed && loadGenerationRef.current === loadGeneration) setHistoryStatus('incomplete');
            // Offline or error — the form still works via local-first saving
          });
      })
      .catch(() => {
        if (isSubscribed) router.push('/auth?mode=login');
      });

    return () => {
      isSubscribed = false;
    };
  }, [router, buildEntries]);

  useEffect(() => {
    let isSubscribed = true;
    const handleSyncResult = (event: Event) => {
      const result = (event as CustomEvent<SyncResult>).detail;
      const ownerId = verifiedUserIdRef.current;
      if (!ownerId) {
        setEntries([]);
        return;
      }
      const entriesVersionAtStart = entriesMutationVersionRef.current;
      buildEntries(ownerId)
        .then(({ items, incomplete }) => {
          if (
            isSubscribed &&
            verifiedUserIdRef.current === ownerId &&
            entriesMutationVersionRef.current === entriesVersionAtStart
          ) {
            setEntries(items);
            setHistoryStatus(incomplete ? 'incomplete' : 'ready');
          }
        })
        .catch(() => { if (isSubscribed && verifiedUserIdRef.current === ownerId) setHistoryStatus('incomplete'); });
      if (isSubscribed && result.synced > 0) {
        setNotice({
          kind: 'success',
          text: `Synced ${result.synced} pending log${result.synced === 1 ? '' : 's'}.`,
        });
        window.setTimeout(() => setNotice(null), 5000);
      } else if (isSubscribed && result.unauthorized) {
        setNotice({
          kind: 'warning',
          text: 'Your session expired before syncing finished. Pending logs remain saved on this device.',
        });
      } else if (isSubscribed && (result.needsAttention ?? 0) > 0) {
        setNotice({
          kind: 'error',
          text: 'One or more queued logs need your attention and were kept on this device.',
        });
      }
    };
    window.addEventListener(SYNC_RESULT_EVENT, handleSyncResult);
    return () => {
      isSubscribed = false;
      window.removeEventListener(SYNC_RESULT_EVENT, handleSyncResult);
    };
  }, [buildEntries]);

  const appendEntry = (item: LogItem) => {
    entriesMutationVersionRef.current += 1;
    setEntries((prev) => [item, ...prev.filter((existing) => existing.id !== item.id)]);
  };

  const showNotice = (kind: string, text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 5000);
  };

  const handleRetryUnknown = async (id: string) => {
    const ownerId = verifiedUserIdRef.current;
    if (!ownerId) return;
    setRetryingId(id);
    try {
      // Retry via syncPendingLogs using the existing local entry and original clientLogId.
      const result = await syncPendingLogs(ownerId);
      const updated = await buildEntries(ownerId).catch(() => null);
      if (updated && verifiedUserIdRef.current === ownerId) {
        entriesMutationVersionRef.current += 1;
        setEntries(updated.items);
        setHistoryStatus(updated.incomplete ? 'incomplete' : 'ready');
      }
      if (result.synced > 0) {
        showNotice('success', 'Recorded successfully. The server acknowledged this health log.');
      } else if ((result.unknownOutcome ?? 0) > 0) {
        showNotice('warning', 'Could not confirm the server result. This log remains queued on your device; check your logs before retrying.');
      } else if (result.unauthorized) {
        showNotice('warning', 'Your session expired. This log remains saved on your device — please sign in again to sync it.');
      }
    } finally {
      setRetryingId((cur) => (cur === id ? null : cur));
    }
  };

  const trySync = async (type: HealthLogType, url: string, payload: Record<string, unknown>): Promise<SaveOutcome> => {
    const ownerId = verifiedUserIdRef.current;
    if (!ownerId || userId !== ownerId) {
      showNotice('error', 'Cannot record a health log until your authenticated identity is verified.');
      return 'FAILED';
    }
    let pending: PendingHealthLog;
    try {
      pending = await savePendingHealthLog(type, payload, ownerId);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message.includes('randomness')
          ? 'Cannot record log: secure identity and randomness are unavailable.'
          : err instanceof Error && err.message.includes('identity')
            ? 'Cannot record offline log: your user identity is not verified. Please sign in while online.'
            : 'Could not save this log on your device. Your form was not cleared. Please try again.';
      showNotice('error', msg);
      return 'FAILED';
    }

    const persisted = await getPendingHealthLogs(ownerId).then((logs) => logs.some((log) => log.id === pending.id)).catch(() => false);
    if (!persisted) {
      showNotice('error', 'Could not save this log on your device. Your form was not cleared. Please try again.');
      return 'FAILED';
    }

    appendEntry({
      id: pending.id,
      type,
      label: type === 'CRISIS_LOG' ? `Crisis — ${(payload.bodyLocation as string) ?? ''}` : type === 'SYMPTOM_LOG' ? `Symptom — ${(payload.symptom as string) ?? ''}` : 'Hydration',
      meta: 'Pending sync',
      badge: 'Pending sync',
      pending: true,
    });

    claimPendingSync(pending.id);
    const queuedMessage = 'Queued: saved on this device and waiting to sync when you are back online.';
    const failedAfterServerMessage = 'The server acknowledged this log, but its local queue state could not be confirmed. Please check your logs before trying again.';
    const isPendingLocally = async (): Promise<boolean> => {
      try {
        const logs = await getPendingHealthLogs(ownerId);
        return logs.some((log) => log.id === pending.id);
      } catch {
        return false;
      }
    };

    try {
      const res = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, clientLogId: pending.id }),
        },
        LOG_POST_TIMEOUT_MS,
      );

      if (res.ok) {
        const created = await res.json();
        const item: LogItem =
          type === 'CRISIS_LOG'
            ? labelForCrisis(created)
            : {
                id: created.id,
                type,
                label: type === 'SYMPTOM_LOG' ? `Symptom — ${created.symptom}` : 'Hydration',
                meta: type === 'SYMPTOM_LOG' ? `Severity ${created.severity}/10` : `${created.amountMl} ml`,
                badge: 'Logged',
                pending: false,
              };
        await removePendingHealthLog(pending.id);
        if (verifiedUserIdRef.current !== ownerId) return 'FAILED';
        setEntries((prev) => prev.map((e) => (e.id === pending.id ? item : e)));
        showNotice('success', 'Recorded successfully. The server acknowledged this health log.');
        return 'SYNCED';
      }

      if (res.status === 401) {
        showNotice('warning', 'Your session expired. This log remains saved on your device — please sign in again to sync it.');
        return 'QUEUED';
      }

      if (res.status === 400 || res.status === 403 || res.status === 409 || res.status === 422) {
        const reason =
          res.status === 403
            ? 'You do not have permission to submit this log. Kept on this device for review.'
            : res.status === 409
              ? 'ID conflict detected on server. Kept on this device for your review.'
              : `Server could not accept this log (HTTP ${res.status}). Kept on this device for your review.`;
        await markEntryAttention(pending.id, true, ownerId, res.status, reason).catch(() => {});
        if (verifiedUserIdRef.current === ownerId) {
          setEntries((prev) =>
            prev.map((e) =>
              e.id === pending.id
                ? { ...e, badge: 'Needs attention', meta: reason, needsAttention: true }
                : e,
            ),
          );
        }
        showNotice(
          'error',
          res.status === 403
            ? 'You do not have permission to submit this log. It was kept on this device and was not marked as synced.'
            : 'This log needs your attention. It was kept on this device and was not marked as synced.',
        );
        return 'ACTION_REQUIRED';
      }

      if (await isPendingLocally()) {
        showNotice('warning', queuedMessage);
        return 'QUEUED';
      }
      showNotice('error', 'Could not confirm that this log remains saved on your device. Please check your logs before trying again.');
      return 'FAILED';
    } catch (error: unknown) {
      if (await isPendingLocally()) {
        const unknown =
          (error instanceof DOMException && error.name === 'AbortError') ||
          (error instanceof Error && error.name === 'AbortError');
        if (unknown) {
          // Persist the ambiguous result before updating the UI. Otherwise a
          // refresh or background queue reload reverts the badge to Pending sync.
          const unknownSaved = await markEntryOutcomeUnknown(pending.id, true, ownerId)
            .then(async () => {
              const logs = await getPendingHealthLogs(ownerId);
              return logs.some((log) => log.id === pending.id && log.unknownOutcome === true);
            })
            .catch(() => false);
          if (!unknownSaved) {
            showNotice('error', 'The server outcome is unconfirmed, but its local status could not be updated. Your form was kept; check your saved logs before retrying.');
            return 'FAILED';
          }
          if (verifiedUserIdRef.current === ownerId) {
            entriesMutationVersionRef.current += 1;
            setEntries((prev) =>
              prev.map((e) =>
                e.id === pending.id
                  ? {
                      ...e,
                      badge: 'Outcome unconfirmed',
                      meta: 'Request timed out — check your logs before retrying',
                      unknownOutcome: true,
                    }
                  : e,
              ),
            );
          }
        }
        showNotice(
          'warning',
          unknown
            ? 'Could not confirm the server result. This log remains queued on your device; check your logs before retrying.'
            : queuedMessage,
        );
        return unknown ? 'UNKNOWN' : 'QUEUED';
      }
      showNotice('error', failedAfterServerMessage);
      return 'FAILED';
    } finally {
      releasePendingSync(pending.id);
    }
  };

  const handleCrisisSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (painScore === null) {
      showNotice('error', 'Choose a pain level from 1 to 10 before saving.');
      return;
    }
    if (!bodyLocation) {
      showNotice('error', 'Select a painful area or enter an other location.');
      return;
    }
    setIsSubmitting(true);
    const submittedPainScore = painScore;
    const submittedLocation = bodyLocation.trim();

    // Surface high-pain (>= 8) guidance immediately without awaiting network or local I/O.
    if (submittedPainScore >= 8) {
      highPainDismissedRef.current = false;
      setHighPainAlert({
        painScore: submittedPainScore,
        bodyLocation: submittedLocation,
        outcome: 'SAVING',
      });
      queueMicrotask(() => highPainAlertRef.current?.focus());
    }

    const payload: CrisisPayload = {
      painScore,
      bodyLocation: submittedLocation,
      trigger: trigger.trim() || undefined,
      medicationTaken,
      loggedAt: new Date().toISOString(),
    };
    const outcome = await trySync('CRISIS_LOG', '/api/crisis-logs', payload as unknown as Record<string, unknown>);
    if (outcome === 'FAILED' || outcome === 'ACTION_REQUIRED') {
      setIsSubmitting(false);
      if (submittedPainScore >= 8 && !highPainDismissedRef.current) {
        setHighPainAlert({ painScore: submittedPainScore, bodyLocation: submittedLocation, outcome });
      }
      return;
    }
    setSelectedPainRegions([]);
    setOtherPainLocation('');
    setTrigger('');
    setMedicationTaken(false);
    setPainScore(null);
    setIsSubmitting(false);

    if (submittedPainScore >= 8 && !highPainDismissedRef.current) {
      setHighPainAlert({
        painScore: submittedPainScore,
        bodyLocation: submittedLocation,
        outcome,
      });
    }
  };

  const handleSymptomSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!symptom.trim()) {
      showNotice('error', 'Symptom is required.');
      return;
    }
    setIsSubmitting(true);
    const payload: SymptomPayload = {
      symptom: symptom.trim(),
      severity: symptomSeverity,
      notes: symptomNotes.trim() || undefined,
      loggedAt: new Date().toISOString(),
    };
    const outcome = await trySync('SYMPTOM_LOG', '/api/symptom-logs', payload as unknown as Record<string, unknown>);
    if (outcome !== 'FAILED' && outcome !== 'ACTION_REQUIRED') {
      setSymptom('');
      setSymptomNotes('');
    }
    setIsSubmitting(false);
  };

  const handleHydrationSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    const ml = Number(amountMl);
    if (!amountMl.trim() || !Number.isSafeInteger(ml) || ml <= 0) {
      showNotice('error', 'Enter a whole number of millilitres greater than 0.');
      return;
    }
    setIsSubmitting(true);
    const payload: HydrationPayload = { amountMl: ml, loggedAt: new Date().toISOString() };
    const outcome = await trySync('HYDRATION_LOG', '/api/hydration-logs', payload as unknown as Record<string, unknown>);
    if (outcome !== 'FAILED' && outcome !== 'ACTION_REQUIRED') setAmountMl('');
    setIsSubmitting(false);
  };

  if (role === 'CAREGIVER' || role === 'PROVIDER') {
    return (
      <div>
        <div className="screen-header">
          <h1 className="screen-title">Log Your Health</h1>
        </div>
        <div className="status-banner status-banner--info">
          {role === 'PROVIDER'
            ? 'Provider accounts use the read-only dashboard and do not log health data.'
            : 'Health logs are recorded on the warrior\u2019s account. Logging will be available here once you are linked to a warrior.'}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="screen-header">
        <h1 className="screen-title">Log Your Health</h1>
        <p className="screen-subtitle">Record a crisis, symptom, or hydration entry. Logs are saved on your device even without connectivity.</p>
        <p className="screen-subtitle">Fields marked with * are required.</p>
      </div>

      {notice && <div className={`status-banner status-banner--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</div>}

      {highPainAlert && (
        <div ref={highPainAlertRef} tabIndex={-1} className="high-pain-alert-box" role="alert" aria-live="assertive">
          <div className="high-pain-alert-header">
            <span className="high-pain-alert-icon" aria-hidden="true">⚠️</span>
            <h2 className="high-pain-alert-title">
               High Pain Severity{highPainAlert.outcome === 'SYNCED' ? ' Recorded' : ''} ({highPainAlert.painScore}/10)
            </h2>
          </div>
          <p className="high-pain-alert-body">
             {highPainAlert.outcome === 'SAVING'
                ? <>Saving your pain entry for <strong>{highPainAlert.bodyLocation}</strong>. </>
                : highPainAlert.outcome === 'FAILED' || highPainAlert.outcome === 'ACTION_REQUIRED'
                ? <>Your pain entry for <strong>{highPainAlert.bodyLocation}</strong> could not be recorded. Your details remain in the form. </>
                : highPainAlert.outcome === 'UNKNOWN'
                  ? <>We could not confirm whether your pain entry reached the server. It remains queued on this device. </>
                : highPainAlert.outcome === 'QUEUED'
                 ? <>Your pain entry for <strong>{highPainAlert.bodyLocation}</strong> was saved on this device and is waiting to sync. </>
                 : <>Your pain entry for <strong>{highPainAlert.bodyLocation}</strong> was acknowledged by the server. </>}
            You reported a high pain level of {highPainAlert.painScore}/10. If you feel you need prompt medical care or support managing this pain, would you like to view emergency assistance options or contact your saved emergency contacts?
          </p>
          <div className="high-pain-alert-actions">
            <button
              type="button"
              className="high-pain-sos-btn"
              onClick={() => {
                highPainDismissedRef.current = true;
                setHighPainAlert(null);
                window.dispatchEvent(new CustomEvent('sicklecare:open-sos'));
              }}
            >
              View Emergency Options (SOS)
            </button>
            <button
              type="button"
              className="high-pain-dismiss-btn"
              onClick={() => {
                highPainDismissedRef.current = true;
                setHighPainAlert(null);
              }}
            >
                Dismiss warning
            </button>
          </div>
        </div>
      )}

      <div className="log-tabs" role="tablist" aria-label="Health log types">
        <button type="button" role="tab" id="health-log-tab-crisis" aria-controls="health-log-panel-crisis" aria-selected={tab === 'crisis'} tabIndex={tab === 'crisis' ? 0 : -1} ref={(element) => { logTabRefs.current.crisis = element; }} onKeyDown={(event) => handleLogTabKeyDown(event, 'crisis')} className={`log-tab-btn ${tab === 'crisis' ? 'log-tab-btn--active' : ''}`} onClick={() => setTab('crisis')}>
          Crisis
        </button>
        <button type="button" role="tab" id="health-log-tab-symptom" aria-controls="health-log-panel-symptom" aria-selected={tab === 'symptom'} tabIndex={tab === 'symptom' ? 0 : -1} ref={(element) => { logTabRefs.current.symptom = element; }} onKeyDown={(event) => handleLogTabKeyDown(event, 'symptom')} className={`log-tab-btn ${tab === 'symptom' ? 'log-tab-btn--active' : ''}`} onClick={() => setTab('symptom')}>
          Symptom
        </button>
        <button type="button" role="tab" id="health-log-tab-hydration" aria-controls="health-log-panel-hydration" aria-selected={tab === 'hydration'} tabIndex={tab === 'hydration' ? 0 : -1} ref={(element) => { logTabRefs.current.hydration = element; }} onKeyDown={(event) => handleLogTabKeyDown(event, 'hydration')} className={`log-tab-btn ${tab === 'hydration' ? 'log-tab-btn--active' : ''}`} onClick={() => setTab('hydration')}>
          Hydration
        </button>
      </div>

      {tab === 'crisis' && (
        <form id="health-log-panel-crisis" role="tabpanel" aria-labelledby="health-log-tab-crisis" tabIndex={0} className="sc-card log-form" onSubmit={handleCrisisSubmit}>
          <h2 className="sc-card-title">Pain Crisis</h2>

          <div>
            <label id="pain-score-label" className="sc-label" htmlFor="painScore">Pain level (1–10) <span className="required-mark" aria-hidden="true">*</span></label>
            <div className="pain-score-choices" role="group" aria-label="Choose pain level from 1 to 10">
              {Array.from({ length: 10 }, (_, index) => index + 1).map((score) => (
                <button
                  key={score}
                  type="button"
                  className={`pain-score-choice${painScore === score ? ' pain-score-choice--selected' : ''}`}
                  aria-pressed={painScore === score}
                  aria-label={`Pain ${score} out of 10`}
                  onClick={() => setPainScore(score)}
                >
                  {score}
                </button>
              ))}
            </div>
            <div className="pain-score-slider">
              <div className="pain-score-slider-header">
                <span id="pain-score-slider-label" className="screen-subtitle">Or adjust with slider</span>
                <output className={`pain-score-value${painScore === null ? ' pain-score-value--empty' : ''}`} htmlFor="painScore" aria-live="polite">{painScore === null ? 'Not set' : `${painScore}/10`}</output>
              </div>
              <input className="log-range" id="painScore" type="range" min={1} max={10} step={1} value={painScore ?? 1} aria-labelledby="pain-score-label pain-score-slider-label" aria-valuetext={painScore === null ? 'Not selected. Choose a pain level from 1 to 10.' : `${painScore} out of 10`} onChange={(e) => setPainScore(Number(e.target.value))} />
            </div>
           </div>

           <BodyPainMap
             selectedRegions={selectedPainRegions}
             onSelectedRegionsChange={setSelectedPainRegions}
             otherLocation={otherPainLocation}
             onOtherLocationChange={setOtherPainLocation}
           />

          <div className="sc-input-group">
            <label className="sc-label" htmlFor="trigger">
              Suspected trigger (optional)
            </label>
            <input className="sc-input" id="trigger" name="trigger" type="text" value={trigger} onChange={(e) => setTrigger(e.target.value)} placeholder="e.g. Cold weather, Stress, Dehydration" />
          </div>

          <label className="log-checkbox-row" htmlFor="medicationTaken">
            <input className="log-checkbox" id="medicationTaken" type="checkbox" checked={medicationTaken} onChange={(e) => setMedicationTaken(e.target.checked)} />
            I took my pain medication for this episode
          </label>

          <button type="submit" className="sc-btn sc-btn--primary log-crisis-submit--inline" disabled={isSubmitting}>
            {isSubmitting && <ButtonSpinner />}
            {isSubmitting ? 'Saving…' : 'Log Crisis'}
          </button>
        </form>
      )}

      {tab === 'symptom' && (
        <form id="health-log-panel-symptom" role="tabpanel" aria-labelledby="health-log-tab-symptom" tabIndex={0} className="sc-card log-form" onSubmit={handleSymptomSubmit}>
          <h2 className="sc-card-title">Symptom</h2>

          <div className="sc-input-group">
            <label className="sc-label" htmlFor="symptom">
              Symptom <span className="required-mark" aria-hidden="true">*</span>
            </label>
            <input className="sc-input" id="symptom" name="symptom" type="text" value={symptom} onChange={(e) => setSymptom(e.target.value)} placeholder="e.g. Headache, Fatigue, Jaundice" required />
          </div>

          <div>
            <label className="sc-label" htmlFor="symptomSeverity">
              Severity (1-10)
            </label>
            <div className="pain-score-row">
              <span className="screen-subtitle">1</span>
              <input className="log-range" id="symptomSeverity" type="range" min={1} max={10} step={1} value={symptomSeverity} onChange={(e) => setSymptomSeverity(Number(e.target.value))} />
              <span className="screen-subtitle">10</span>
              <span className="pain-score-value">{symptomSeverity}</span>
            </div>
          </div>

          <div className="sc-input-group">
            <label className="sc-label" htmlFor="symptomNotes">
              Notes (optional)
            </label>
            <textarea className="sc-input" id="symptomNotes" name="notes" value={symptomNotes} onChange={(e) => setSymptomNotes(e.target.value)} placeholder="Anything else you want to remember" rows={3} />
          </div>

          <button type="submit" className="sc-btn sc-btn--primary" disabled={isSubmitting}>
            {isSubmitting && <ButtonSpinner />}
            {isSubmitting ? 'Saving…' : 'Log Symptom'}
          </button>
        </form>
      )}

      {tab === 'hydration' && (
        <form id="health-log-panel-hydration" role="tabpanel" aria-labelledby="health-log-tab-hydration" tabIndex={0} className="sc-card log-form" onSubmit={handleHydrationSubmit}>
          <h2 className="sc-card-title">Hydration</h2>
          <p className="screen-subtitle">Track your fluid intake and follow the hydration guidance provided by your healthcare team.</p>

          <div className="sc-input-group">
            <label className="sc-label" htmlFor="amountMl">
              Amount (ml) <span className="required-mark" aria-hidden="true">*</span>
            </label>
            <input className="sc-input" id="amountMl" name="amountMl" type="number" min={1} step={1} inputMode="numeric" value={amountMl} onChange={(e) => setAmountMl(e.target.value)} placeholder="e.g. 500" required />
          </div>

          <button type="submit" className="sc-btn sc-btn--primary" disabled={isSubmitting}>
            {isSubmitting && <ButtonSpinner />}
            {isSubmitting ? 'Saving…' : 'Log Hydration'}
          </button>
        </form>
      )}

      <h2 className="log-history-title">Recent logs</h2>
      {entries.some((item) => item.needsAttention) && (
        <div className="status-banner status-banner--error" role="alert">
          Action required: one or more offline logs could not sync automatically and remain saved on this device for your review.
        </div>
      )}
      {historyStatus === 'loading' && <p className="screen-subtitle" role="status">Checking your recent logs…</p>}
      {historyStatus === 'incomplete' && <p className="screen-subtitle" role="status">Some recent logs could not be loaded. Entries available on this device or returned by the server are shown below.</p>}
      {entries.length === 0 ? (
        historyStatus === 'ready' ? <p className="screen-subtitle">Nothing logged yet.</p> : null
      ) : (
        <ul className="log-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {entries.slice(0, 15).map((item) => (
            <li key={item.id} className={`log-item${item.pending ? ' log-item--pending' : ''}`}>
              <div>
                <div className="log-item-label">{item.label}</div>
                <div className="log-item-meta">{item.meta}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span
                  className={`log-item-badge${
                    item.needsAttention || item.badge === 'Severe'
                      ? ' log-item-badge--severe'
                      : item.pending
                        ? ' log-item-badge--pending'
                        : item.badge === 'Moderate'
                          ? ' log-item-badge--moderate'
                          : ' log-item-badge--mild'
                  }`}
                >
                  {item.badge}
                </span>
                {item.needsAttention && (
                  <span className="log-item-attention-note">Saved on this device — review required</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
