'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  savePendingHealthLog,
  removePendingHealthLog,
  getPendingHealthLogs,
  setActiveUserId,
  HealthLogType,
  PendingHealthLog,
} from '@/lib/offline/healthLogs';
import { claimPendingSync, releasePendingSync, SYNC_RESULT_EVENT } from '@/lib/offline/sync';
import type { SyncResult } from '@/lib/offline/sync';
import ButtonSpinner from '@/components/ButtonSpinner';
import BodyPainMap from '@/components/BodyPainMap';
import '../screens.css';

type LogTab = 'crisis' | 'symptom' | 'hydration';
type SaveOutcome = 'FAILED' | 'QUEUED' | 'SYNCED';

interface LogItem {
  id: string;
  type: string;
  label: string;
  meta: string;
  badge: string;
  pending: boolean;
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
  const [role, setRole] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const verifiedUserIdRef = useRef<string | null>(null);
  const loadGenerationRef = useRef(0);
  const [notice, setNotice] = useState<{ kind: string; text: string } | null>(null);
  const [entries, setEntries] = useState<LogItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [highPainAlert, setHighPainAlert] = useState<{ painScore: number; bodyLocation: string; outcome: SaveOutcome } | null>(null);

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

  const bodyLocation = [
    ...selectedPainRegions.map(formatPainRegion),
    ...(otherPainLocation.trim() ? [`Other: ${otherPainLocation.trim()}`] : []),
  ].join(', ');

  const pendingToItem = useCallback((p: PendingHealthLog): LogItem => {
    const payload = p.payload as { bodyLocation?: string; painScore?: number; symptom?: string; severity?: number; amountMl?: number };
    return {
      id: p.id,
      type: p.type,
      label: p.type === 'CRISIS_LOG' ? `Crisis — ${payload.bodyLocation ?? ''}` : p.type === 'SYMPTOM_LOG' ? `Symptom — ${payload.symptom ?? ''}` : 'Hydration',
      meta: p.type === 'CRISIS_LOG' ? `Pain ${payload.painScore ?? '?'}/10` : p.type === 'SYMPTOM_LOG' ? `Severity ${payload.severity ?? '?'}/10` : `${payload.amountMl ?? '?'} ml`,
      badge: 'Pending sync',
      pending: true,
    };
  }, []);

  const buildEntries = useCallback(async (ownerId: string): Promise<LogItem[]> => {
    // SECURITY & PRIVACY: Only query pending logs if a verified authenticated userId is provided.
    // If auth is loading, unverified, or expired, do NOT query getPendingHealthLogs(undefined)
    // as that would disclose other users' pending records stored on this device.
    if (!ownerId || verifiedUserIdRef.current !== ownerId) return [];
    const responses = await Promise.all([
      fetch('/api/crisis-logs'),
      fetch('/api/symptom-logs'),
      fetch('/api/hydration-logs'),
    ]);
    if (responses.some((r) => r.status === 401)) throw new Error('AUTH_EXPIRED');
    const [pending, serverCrisis, serverSymptom, serverHydration] = await Promise.all([
      getPendingHealthLogs(ownerId),
      ...responses.map((r) => (r.ok ? r.json() : Promise.resolve([]))),
    ]);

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

    return [...pending.map(pendingToItem), ...serverItems];
  }, [pendingToItem]);

  useEffect(() => {
    let isSubscribed = true;
    const loadGeneration = ++loadGenerationRef.current;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('tab');
    const requestedTab: LogTab | null = requested === 'symptom' || requested === 'hydration' || requested === 'crisis' ? requested : null;

    fetch('/api/auth/me')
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
        buildEntries(data.id)
          .then((items) => {
            if (isSubscribed && loadGenerationRef.current === loadGeneration && verifiedUserIdRef.current === data.id) setEntries(items);
          })
          .catch((error: unknown) => {
            if (error instanceof Error && error.message === 'AUTH_EXPIRED' && isSubscribed) {
              verifiedUserIdRef.current = null;
              setUserId(null);
              setEntries([]);
              setActiveUserId(null);
              router.push('/auth?mode=login');
            }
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
      buildEntries(ownerId)
        .then((items) => {
          if (isSubscribed && verifiedUserIdRef.current === ownerId) setEntries(items);
        })
        .catch(() => {});
      if (isSubscribed && result.synced > 0) {
        setNotice({
          kind: 'success',
          text: `Synced ${result.synced} pending log${result.synced === 1 ? '' : 's'}.`,
        });
        window.setTimeout(() => setNotice(null), 5000);
      }
    };
    window.addEventListener(SYNC_RESULT_EVENT, handleSyncResult);
    return () => {
      isSubscribed = false;
      window.removeEventListener(SYNC_RESULT_EVENT, handleSyncResult);
    };
  }, [buildEntries]);

  const appendEntry = (item: LogItem) => setEntries((prev) => [item, ...prev]);

  const showNotice = (kind: string, text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 5000);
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
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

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
      if (await isPendingLocally()) {
        showNotice('warning', queuedMessage);
        return 'QUEUED';
      }
      showNotice('error', 'Could not confirm that this log remains saved on your device. Please check your logs before trying again.');
      return 'FAILED';
    } catch {
      if (await isPendingLocally()) {
        showNotice('warning', queuedMessage);
        return 'QUEUED';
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
    const payload: CrisisPayload = {
      painScore,
      bodyLocation: submittedLocation,
      trigger: trigger.trim() || undefined,
      medicationTaken,
      loggedAt: new Date().toISOString(),
    };
    const outcome = await trySync('CRISIS_LOG', '/api/crisis-logs', payload as unknown as Record<string, unknown>);
    if (outcome === 'FAILED') {
      setIsSubmitting(false);
      if (submittedPainScore >= 8) setHighPainAlert({ painScore: submittedPainScore, bodyLocation: submittedLocation, outcome });
      return;
    }
    setSelectedPainRegions([]);
    setOtherPainLocation('');
    setTrigger('');
    setMedicationTaken(false);
    setPainScore(null);
    setIsSubmitting(false);

    if (submittedPainScore >= 8) {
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
    if (outcome !== 'FAILED') {
      setSymptom('');
      setSymptomNotes('');
    }
    setIsSubmitting(false);
  };

  const handleHydrationSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    const ml = Number(amountMl);
    if (!amountMl.trim() || !Number.isFinite(ml) || ml <= 0) {
      showNotice('error', 'Enter an amount greater than 0 ml.');
      return;
    }
    setIsSubmitting(true);
    const payload: HydrationPayload = { amountMl: Math.round(ml), loggedAt: new Date().toISOString() };
    const outcome = await trySync('HYDRATION_LOG', '/api/hydration-logs', payload as unknown as Record<string, unknown>);
    if (outcome !== 'FAILED') setAmountMl('');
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

      {notice && <div className={`status-banner status-banner--${notice.kind}`}>{notice.text}</div>}

      {highPainAlert && (
        <div className="high-pain-alert-box" role="alert" aria-live="assertive">
          <div className="high-pain-alert-header">
            <span className="high-pain-alert-icon" aria-hidden="true">⚠️</span>
            <h2 className="high-pain-alert-title">
               High Pain Severity{highPainAlert.outcome === 'SYNCED' ? ' Recorded' : ''} ({highPainAlert.painScore}/10)
            </h2>
          </div>
          <p className="high-pain-alert-body">
             {highPainAlert.outcome === 'FAILED'
               ? <>Your pain entry for <strong>{highPainAlert.bodyLocation}</strong> could not be recorded. Your details remain in the form. </>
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
                setHighPainAlert(null);
                window.dispatchEvent(new CustomEvent('sicklecare:open-sos'));
              }}
            >
              View Emergency Options (SOS)
            </button>
            <button
              type="button"
              className="high-pain-dismiss-btn"
              onClick={() => setHighPainAlert(null)}
            >
              Dismiss / I am okay
            </button>
          </div>
        </div>
      )}

      <div className="log-tabs" role="tablist" aria-label="Health log types">
        <button type="button" role="tab" aria-selected={tab === 'crisis'} className={`log-tab-btn ${tab === 'crisis' ? 'log-tab-btn--active' : ''}`} onClick={() => setTab('crisis')}>
          Crisis
        </button>
        <button type="button" role="tab" aria-selected={tab === 'symptom'} className={`log-tab-btn ${tab === 'symptom' ? 'log-tab-btn--active' : ''}`} onClick={() => setTab('symptom')}>
          Symptom
        </button>
        <button type="button" role="tab" aria-selected={tab === 'hydration'} className={`log-tab-btn ${tab === 'hydration' ? 'log-tab-btn--active' : ''}`} onClick={() => setTab('hydration')}>
          Hydration
        </button>
      </div>

      {tab === 'crisis' && (
        <form className="sc-card log-form" onSubmit={handleCrisisSubmit}>
          <h2 className="sc-card-title">Pain Crisis</h2>

          <div>
             <label className="sc-label" htmlFor="painScore">Pain level (1-10) <span className="required-mark" aria-hidden="true">*</span></label>
            <div className="pain-score-row">
               <span className="screen-subtitle">1</span>
               <input className="log-range" id="painScore" type="range" min={1} max={10} step={1} value={painScore ?? 1} aria-valuetext={painScore === null ? 'Not selected. Choose a pain level from 1 to 10.' : `${painScore} out of 10`} onChange={(e) => setPainScore(Number(e.target.value))} />
               <span className="screen-subtitle">10</span>
               <output className={`pain-score-value${painScore === null ? ' pain-score-value--empty' : ''}`} htmlFor="painScore">{painScore ?? '—'}</output>
             </div>
             {painScore === null && <p className="screen-subtitle pain-score-prompt">Move the slider to choose your pain level.</p>}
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

          <button type="submit" className="sc-btn sc-btn--primary" disabled={isSubmitting}>
            {isSubmitting && <ButtonSpinner />}
            {isSubmitting ? 'Saving…' : 'Log Crisis'}
          </button>
        </form>
      )}

      {tab === 'symptom' && (
        <form className="sc-card log-form" onSubmit={handleSymptomSubmit}>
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
        <form className="sc-card log-form" onSubmit={handleHydrationSubmit}>
          <h2 className="sc-card-title">Hydration</h2>
          <p className="screen-subtitle">Staying hydrated is key to preventing crises.</p>

          <div className="sc-input-group">
            <label className="sc-label" htmlFor="amountMl">
              Amount (ml) <span className="required-mark" aria-hidden="true">*</span>
            </label>
            <input className="sc-input" id="amountMl" name="amountMl" type="number" min={1} value={amountMl} onChange={(e) => setAmountMl(e.target.value)} placeholder="e.g. 500" required />
          </div>

          <button type="submit" className="sc-btn sc-btn--primary" disabled={isSubmitting}>
            {isSubmitting && <ButtonSpinner />}
            {isSubmitting ? 'Saving…' : 'Log Hydration'}
          </button>
        </form>
      )}

      <h2 className="log-history-title">Recent logs</h2>
      {entries.length === 0 ? (
        <p className="screen-subtitle">Nothing logged yet.</p>
      ) : (
        <ul className="log-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {entries.slice(0, 15).map((item) => (
            <li key={item.id} className={`log-item${item.pending ? ' log-item--pending' : ''}`}>
              <div>
                <div className="log-item-label">{item.label}</div>
                <div className="log-item-meta">{item.meta}</div>
              </div>
              <span className={`log-item-badge${item.pending ? ' log-item-badge--pending' : item.badge === 'Severe' ? ' log-item-badge--severe' : item.badge === 'Moderate' ? ' log-item-badge--moderate' : ' log-item-badge--mild'}`}>
                {item.badge}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
