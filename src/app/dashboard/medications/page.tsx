'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  savePendingHealthLog,
  getPendingHealthLogs,
  removePendingHealthLog,
  markEntryAttention,
  markEntryOutcomeUnknown,
  recordTransientRetry,
  setActiveUserId,
  PendingHealthLog,
} from '@/lib/offline/healthLogs';
import {
  claimPendingSync,
  releasePendingSync,
  SYNC_RESULT_EVENT,
  syncPendingLogs,
  MAX_TRANSIENT_RETRIES,
} from '@/lib/offline/sync';
import { MEDICATION_FREQUENCIES, MedicationFrequency } from '@/lib/validations';
import '../screens.css';

const MEDICATION_POST_TIMEOUT_MS = 8000;

function MedicationIcon({ type }: { type: 'clock' | 'bell' | 'alert' | 'info' }): React.JSX.Element {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (type === 'clock') return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
  if (type === 'bell') return <svg {...common}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" /></svg>;
  if (type === 'info') return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 10v6M12 7h.01" /></svg>;
  return <svg {...common}><path d="m12 3 9 17H3L12 3Z" /><path d="M12 9v5M12 17h.01" /></svg>;
}

function isTimeoutError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = MEDICATION_POST_TIMEOUT_MS,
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

interface MedicationLogItem {
  id: string;
  medicationId: string;
  status: 'TAKEN' | 'SKIPPED' | 'SNOOZED' | string;
  needsReview: boolean;
  loggedAt: string;
}

interface MedicationItem {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  timesOfDay: string;
  deletedAt: string | null;
  createdAt: string;
  logs: MedicationLogItem[];
}

interface ScheduledDose {
  doseId: string;
  medicationId: string;
  medicationName: string;
  dosage: string;
  scheduledTime: string; // HH:MM
  status:
    | 'DUE'
    | 'UPCOMING'
    | 'TAKEN'
    | 'SKIPPED'
    | 'SNOOZED'
    | 'PENDING_SYNC'
    | 'NEEDS_ATTENTION'
    | 'UNKNOWN_OUTCOME';
  logId?: string;
  pendingLogId?: string;
  attentionReason?: string;
  needsReview?: boolean;
}

const FREQUENCY_LABELS: Record<string, string> = {
  DAILY: 'Once Daily',
  TWICE_DAILY: 'Twice Daily',
  THREE_TIMES_DAILY: '3 Times Daily',
  EVERY_OTHER_DAY: 'Every Other Day',
  WEEKLY: 'Weekly',
  AS_NEEDED: 'As Needed (PRN)',
};

const MEDICATION_TABS = ['today', 'medications', 'add'] as const;
type MedicationTab = (typeof MEDICATION_TABS)[number];

function formatTime12h(time24: string): string {
  if (!time24 || !time24.includes(':')) return time24 || '';
  const [hStr, mStr] = time24.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return time24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  const mPadded = m < 10 ? `0${m}` : `${m}`;
  return `${h12}:${mPadded} ${ampm}`;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const COMMON_TIMEZONES = [
  'Africa/Lagos',
  'Africa/Accra',
  'Africa/Nairobi',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Europe/London',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'UTC',
];

export default function MedicationsPage(): React.JSX.Element {
  const [role, setRole] = useState<string>('WARRIOR');
  const [medications, setMedications] = useState<MedicationItem[]>([]);
  const [pendingLogs, setPendingLogs] = useState<PendingHealthLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'today' | 'medications' | 'add' | 'history'>('today');
  const medicationTabRefs = useRef<Record<MedicationTab, HTMLButtonElement | null>>({
    today: null,
    medications: null,
    add: null,
  });
  const [notice, setNotice] = useState<{ kind: 'success' | 'error' | 'info' | 'warning'; text: string } | null>(null);
  const [attentionBannerDismissed, setAttentionBannerDismissed] = useState(false);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);

  // Add Form state
  const [addName, setAddName] = useState('');
  const [addDosage, setAddDosage] = useState('');
  const [addFrequency, setAddFrequency] = useState<MedicationFrequency>('DAILY');
  const [addTimesOfDay, setAddTimesOfDay] = useState('08:00');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit Form state
  const [editingMed, setEditingMed] = useState<MedicationItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editDosage, setEditDosage] = useState('');
  const [editFrequency, setEditFrequency] = useState<MedicationFrequency>('DAILY');
  const [editTimesOfDay, setEditTimesOfDay] = useState('');

  // Selected med for history
  const [historyMedId, setHistoryMedId] = useState<string | null>(null);

  // Notification permission state
  // Read browser permission after mount so SSR and the first client render match.
  const [notificationPermission, setNotificationPermission] = useState<string>('unsupported');

  // Background push reminder state
  const [pushSupported, setPushSupported] = useState<boolean>(false);
  const [serverVapidConfigured, setServerVapidConfigured] = useState<boolean | null>(null);
  const [serverDispatchEnabled, setServerDispatchEnabled] = useState<boolean>(false);
  const [serverVapidKey, setServerVapidKey] = useState<string | null>(null);
  const [backgroundSubscribed, setBackgroundSubscribed] = useState<boolean>(false);
  const [preferencesEnabled, setPreferencesEnabled] = useState<boolean>(false);
  const [userTimezone, setUserTimezone] = useState<string>('Africa/Lagos');
  const [isPushToggling, setIsPushToggling] = useState<boolean>(false);
  const activeUserIdRef = useRef<string | null>(null);
  const loadGenerationRef = useRef(0);

  const showNotice = useCallback((kind: 'success' | 'error' | 'info' | 'warning', text: string) => {
    setNotice({ kind, text });
  }, []);

  const handleMedicationTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentTab: MedicationTab) => {
    const currentIndex = MEDICATION_TABS.indexOf(currentTab);
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % MEDICATION_TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + MEDICATION_TABS.length) % MEDICATION_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = MEDICATION_TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      medicationTabRefs.current[MEDICATION_TABS[nextIndex]]?.focus();
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setActiveTab(currentTab);
    }
  };

  useEffect(() => {
    let isSubscribed = true;
    const runFetch = async () => {
      const loadGeneration = ++loadGenerationRef.current;
      activeUserIdRef.current = null;
      await Promise.resolve();
      const isRequestCurrent = () => isSubscribed && loadGenerationRef.current === loadGeneration;
      if (isRequestCurrent()) {
        setMedications([]);
        setPendingLogs([]);
      }
      let currentUserId: string | null = null;
      const isCurrent = () => isRequestCurrent() && activeUserIdRef.current === currentUserId;
      try {
        const meRes = await fetch('/api/auth/me');
        if (!isRequestCurrent()) return;
        if (!meRes.ok) {
          if (isRequestCurrent()) {
            activeUserIdRef.current = null;
            setMedications([]);
            setPendingLogs([]);
            setRole('WARRIOR');
            setIsLoading(false);
          }
          return;
        }
        const me = await meRes.json();
        if (!isRequestCurrent()) return;
        if (typeof me.id !== 'string' || !me.id.trim()) return;
        currentUserId = me.id;
        activeUserIdRef.current = currentUserId;
        if (!isCurrent()) return;
        setRole(me.role || 'WARRIOR');
        setActiveUserId(currentUserId);

        // Never request private medication data until this render has a verified owner.
        const res = await fetch('/api/medications');
        if (!isCurrent()) return;
        if (res.status === 401) {
          if (isCurrent()) {
            activeUserIdRef.current = null;
            setMedications([]);
            setPendingLogs([]);
          }
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (!isCurrent()) return;
          setMedications(Array.isArray(data) ? data : []);
        }
      } catch {
        if (isCurrent()) showNotice('info', 'Offline mode: loading saved data from this device.');
      } finally {
        if (isCurrent()) setIsLoading(false);
      }

      try {
        // Scope pending logs strictly to the active authenticated warrior.
        // If not authenticated, do NOT display any pending logs (empty queue).
        if (currentUserId && isCurrent()) {
          const pending = await getPendingHealthLogs(currentUserId);
          if (isCurrent()) {
            const medPending = pending.filter((p) => p.type === 'MEDICATION_LOG');
            setPendingLogs(medPending);
          }
        } else if (isCurrent()) {
          setPendingLogs([]);
        }
      } catch {
        // ignore
      }

      if (typeof window !== 'undefined') {
        if ('Notification' in window) {
          setNotificationPermission(Notification.permission);
        }
        const supported =
          'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
          if (isCurrent()) setPushSupported(supported);

        try {
          const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos';
           if (isCurrent()) setUserTimezone(tz);

          const [vapidRes, prefRes] = await Promise.all([
            fetch('/api/notifications/vapid-public-key'),
            fetch('/api/notifications/preferences'),
          ]);

           if (isCurrent() && vapidRes.ok) {
             const vapidData = await vapidRes.json();
             if (!isCurrent()) return;
             setServerVapidConfigured(Boolean(vapidData.configured));
             setServerDispatchEnabled(Boolean(vapidData.deliveryEnabled));
            setServerVapidKey(vapidData.publicKey || null);
           } else if (isCurrent()) {
            setServerVapidConfigured(false);
            setServerDispatchEnabled(false);
          }

           if (isCurrent() && prefRes.ok) {
             const prefData = await prefRes.json();
             if (!isCurrent()) return;
             setPreferencesEnabled(Boolean(prefData.enabled));
            if (prefData.timezone) {
              setUserTimezone(prefData.timezone);
            }
          }

          if (supported && 'serviceWorker' in navigator) {
            const regPromise = navigator.serviceWorker.ready;
            const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000));
            const reg = await Promise.race([regPromise, timeoutPromise]);
            if (reg && isCurrent()) {
               const sub = await reg.pushManager.getSubscription();
               if (isCurrent()) setBackgroundSubscribed(Boolean(sub));
            }
          }
        } catch {
          // Gracefully handle offline / fetch failures without blocking page
          if (isCurrent()) {
            setServerVapidConfigured((prev) => (prev === null ? false : prev));
          }
        }
      }
    };

    void runFetch();

    const handleSyncChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ needsAttention?: number }>).detail;
      if (detail?.needsAttention && detail.needsAttention > 0) {
        setAttentionBannerDismissed(false);
      }
      if (activeUserIdRef.current) void runFetch();
    };
    window.addEventListener(SYNC_RESULT_EVENT, handleSyncChanged);
    return () => {
      isSubscribed = false;
      window.removeEventListener(SYNC_RESULT_EVENT, handleSyncChanged);
    };
  }, [showNotice]);

  // Compute Today's Doses
  const todayDoses = useMemo((): ScheduledDose[] => {
    const doses: ScheduledDose[] = [];
    const now = new Date();
    const todayYMD = now.toISOString().slice(0, 10);
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();
    const currentMinsTotal = currentHour * 60 + currentMinute;

    medications.forEach((med) => {
      if (med.deletedAt) return; // skip archived

      const rawTimes = med.timesOfDay
        ? med.timesOfDay.split(',').map((t) => t.trim()).filter(Boolean)
        : [];

      // For PRN / As Needed without specific times, show a single generic dose row
      if (med.frequency === 'AS_NEEDED' && rawTimes.length === 0) {
        const matchingPrnPending =
          pendingLogs.find(
            (p) => p.payload?.medicationId === med.id && p.payload?.scheduledTime === 'As Needed' && p.needsAttention,
          ) ||
          pendingLogs.find(
            (p) => p.payload?.medicationId === med.id && p.payload?.scheduledTime === 'As Needed' && p.unknownOutcome,
          ) ||
          pendingLogs.find(
            (p) => p.payload?.medicationId === med.id && p.payload?.scheduledTime === 'As Needed',
          );
        const todayLogs = (med.logs || []).filter((l) => l.loggedAt && l.loggedAt.startsWith(todayYMD));
        const lastLog = todayLogs[0];
        let prnStatus: ScheduledDose['status'] = lastLog ? (lastLog.status as ScheduledDose['status']) : 'UPCOMING';
        if (matchingPrnPending) {
          prnStatus = matchingPrnPending.needsAttention
            ? 'NEEDS_ATTENTION'
            : matchingPrnPending.unknownOutcome
              ? 'UNKNOWN_OUTCOME'
              : 'PENDING_SYNC';
        }
        doses.push({
          doseId: `${med.id}_prn`,
          medicationId: med.id,
          medicationName: med.name,
          dosage: med.dosage,
          scheduledTime: 'As Needed',
          status: prnStatus,
          logId: lastLog?.id,
          pendingLogId: matchingPrnPending?.id,
          attentionReason: matchingPrnPending?.attentionReason,
          needsReview: lastLog?.needsReview,
        });
        return;
      }

      rawTimes.forEach((timeStr) => {
        const [hStr, mStr] = timeStr.split(':');
        const h = parseInt(hStr, 10);
        const m = parseInt(mStr, 10);
        const schedMins = isNaN(h) || isNaN(m) ? 0 : h * 60 + m;

        // Check pending offline logs first, prioritizing attention-needed and unconfirmed-outcome states
        const slotPending = pendingLogs.filter(
          (p) => p.payload?.medicationId === med.id && p.payload?.scheduledTime === timeStr,
        );
        const matchingPending =
          slotPending.find((p) => p.needsAttention) ||
          slotPending.find((p) => p.unknownOutcome) ||
          slotPending[0];

        // Find existing server log for today around this scheduled time slot
        const todayLogs = (med.logs || []).filter((l) => {
          if (!l.loggedAt || !l.loggedAt.startsWith(todayYMD)) return false;
          const logDate = new Date(l.loggedAt);
          const logMins = logDate.getHours() * 60 + logDate.getMinutes();
          // within 2 hours or same slot
          return Math.abs(logMins - schedMins) <= 120;
        });

        const matchingLog = todayLogs[0];

        let status: ScheduledDose['status'] = 'UPCOMING';
        if (matchingPending) {
          if (matchingPending.needsAttention) {
            status = 'NEEDS_ATTENTION';
          } else if (matchingPending.unknownOutcome) {
            status = 'UNKNOWN_OUTCOME';
          } else {
            status = 'PENDING_SYNC';
          }
        } else if (matchingLog) {
          status = matchingLog.status as ScheduledDose['status'];
        } else if (currentMinsTotal >= schedMins) {
          status = 'DUE';
        } else {
          status = 'UPCOMING';
        }

        doses.push({
          doseId: `${med.id}_${timeStr}`,
          medicationId: med.id,
          medicationName: med.name,
          dosage: med.dosage,
          scheduledTime: timeStr,
          status,
          logId: matchingLog?.id,
          pendingLogId: matchingPending?.id,
          attentionReason: matchingPending?.attentionReason,
          needsReview: matchingLog?.needsReview,
        });
      });
    });

    // Sort by scheduled time
    return doses.sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
  }, [medications, pendingLogs]);

  // Request browser notification permission
  const handleRequestNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm === 'granted') {
        showNotice('success', 'In-app notification permission granted for active sessions.');
      } else if (perm === 'denied') {
        showNotice('warning', 'Notification permission was denied. Due doses will display inside the app.');
      }
    } catch {
      showNotice('error', 'Unable to request notification permission in this environment.');
    }
  };

  // Enable background Web Push reminders
  const handleEnableBackgroundReminders = async () => {
    if (!serverDispatchEnabled) {
      showNotice('warning', 'Background medication delivery is not active yet. Use in-app reminders while the app is open.');
      return;
    }
    if (!pushSupported) {
      showNotice('warning', 'Background push notifications are not supported on this device/browser.');
      return;
    }
    let activeKey = serverVapidKey;
    if (!activeKey) {
      try {
        const vapidRes = await fetch('/api/notifications/vapid-public-key');
        if (vapidRes.ok) {
          const vapidData = await vapidRes.json();
          if (vapidData.configured && vapidData.publicKey) {
            activeKey = vapidData.publicKey;
            setServerVapidKey(activeKey);
            setServerVapidConfigured(true);
          }
        }
      } catch {
        // network error
      }
    }
    if (!activeKey) {
      showNotice('warning', 'Push notifications are not configured on the server.');
      return;
    }

    setIsPushToggling(true);
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      if (perm !== 'granted') {
        showNotice('warning', 'Notification permission was denied. Due doses will display inside the app only.');
        setIsPushToggling(false);
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const convertedKey = urlBase64ToUint8Array(activeKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: convertedKey,
        });
      }

      const subJson = sub.toJSON();
      if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
        throw new Error('Incomplete push subscription generated by browser');
      }

      const subRes = await fetch('/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          keys: {
            p256dh: subJson.keys.p256dh,
            auth: subJson.keys.auth,
          },
          userAgent: navigator.userAgent,
        }),
      });

      if (!subRes.ok) {
        const err = await subRes.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to register push subscription with server');
      }

      const prefRes = await fetch('/api/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: true,
          timezone: userTimezone,
        }),
      });

      if (!prefRes.ok) {
        const err = await prefRes.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update reminder preferences');
      }

      setBackgroundSubscribed(true);
      setPreferencesEnabled(true);
      showNotice('success', 'Background reminder requests are enabled. Delivery depends on network availability, browser support, and background processing.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to enable background reminders';
      showNotice('error', msg);
    } finally {
      setIsPushToggling(false);
    }
  };

  // Disable background Web Push reminders
  const handleDisableBackgroundReminders = async () => {
    setIsPushToggling(true);
    try {
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await fetch('/api/notifications/push-subscription', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          }).catch(() => {});
          await sub.unsubscribe().catch(() => {});
        }
      }

      await fetch('/api/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: false,
          timezone: userTimezone,
        }),
      });

      setBackgroundSubscribed(false);
      setPreferencesEnabled(false);
      showNotice('info', 'Background reminders turned off.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to disable background reminders';
      showNotice('error', msg);
    } finally {
      setIsPushToggling(false);
    }
  };

  // Update timezone preference
  const handleTimezoneChange = async (newTz: string) => {
    setUserTimezone(newTz);
    if (preferencesEnabled) {
      try {
        const res = await fetch('/api/notifications/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            enabled: true,
            timezone: newTz,
          }),
        });
        if (res.ok) {
          showNotice('success', `Reminder timezone updated to ${newTz}`);
        }
      } catch {
        showNotice('warning', 'Timezone update saved locally; will sync with server when online.');
      }
    }
  };

  // Dose action logger (Take, Skip, Snooze)
  const handleLogDose = async (
    medicationId: string,
    scheduledTime: string,
    status: 'TAKEN' | 'SKIPPED' | 'SNOOZED',
  ) => {
    const ownerId = activeUserIdRef.current;
    if (!ownerId) {
      showNotice('error', 'Authentication identity required to log medication doses.');
      return;
    }
    const nowIso = new Date().toISOString();
    let pendingEntry: PendingHealthLog | null = null;
    try {
      const basePayload = {
        medicationId,
        status,
        scheduledTime,
        loggedAt: nowIso,
      };
      pendingEntry = await savePendingHealthLog('MEDICATION_LOG', basePayload, ownerId);
      if (activeUserIdRef.current !== ownerId) return;
      pendingEntry.payload.clientLogId = pendingEntry.id;
      setPendingLogs((prev) => [...prev, pendingEntry as PendingHealthLog]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message.includes('randomness')
          ? 'Cannot record dose: secure identity and randomness are unavailable.'
          : err instanceof Error && err.message.includes('identity')
            ? 'Authentication identity required to log medication doses.'
            : 'Could not save this medication dose on your device. No dose was recorded. Please try again.';
      showNotice('error', msg);
      return;
    }

    claimPendingSync(pendingEntry.id);
    try {
      const res = await fetchWithTimeout(
        `/api/medications/${encodeURIComponent(medicationId)}/log`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...pendingEntry.payload,
            clientLogId: pendingEntry.id,
          }),
        },
        MEDICATION_POST_TIMEOUT_MS,
      );

      if (res.ok) {
        await removePendingHealthLog(pendingEntry.id);
        const createdLog = await res.json();
        if (activeUserIdRef.current !== ownerId) return;
        setPendingLogs((prev) => prev.filter((p) => p.id !== pendingEntry?.id));

        // Update local medication log state
        setMedications((prev) =>
          prev.map((m) =>
            m.id === medicationId ? { ...m, logs: [createdLog, ...(m.logs || [])] } : m,
          ),
        );

        const statusMsg =
          status === 'TAKEN'
            ? 'Dose recorded as taken and synced.'
            : status === 'SKIPPED'
              ? 'Dose marked as skipped and synced.'
              : 'Dose snoozed for 15 minutes (synced).';
        showNotice('success', statusMsg);
        return;
      }

      if (res.status === 401) {
        showNotice(
          'warning',
          'Your session expired. This dose log remains saved on this device — please sign in again to sync it.',
        );
        return;
      }

      if (res.status === 400 || res.status === 403 || res.status === 409 || res.status === 422) {
        const reason =
          res.status === 403
            ? 'You do not have permission to log this medication dose (HTTP 403). Your local record is preserved.'
            : res.status === 409
              ? 'An ID conflict occurred on the server (HTTP 409). Your local record is preserved for review.'
              : `The server could not accept this dose log (HTTP ${res.status}). Your local record is preserved for review.`;
        await markEntryAttention(pendingEntry.id, true, ownerId, res.status, reason).catch(() => {});
        if (activeUserIdRef.current !== ownerId) return;
        setPendingLogs((prev) =>
          prev.map((p) =>
            p.id === pendingEntry?.id
              ? { ...p, needsAttention: true, lastErrorStatus: res.status, attentionReason: reason, unknownOutcome: false }
              : p,
          ),
        );
        setAttentionBannerDismissed(false);
        showNotice(
          'error',
          res.status === 403
            ? 'Permission denied while syncing this dose log. Your local entry was preserved for your review.'
            : 'This dose log needs your attention and was not synced. Your local entry was preserved.',
        );
        return;
      }

      if (res.status === 408 || res.status === 429 || (res.status >= 500 && res.status <= 599)) {
        const retryState = await recordTransientRetry(
          pendingEntry.id,
          res.status,
          ownerId,
          MAX_TRANSIENT_RETRIES,
        ).catch(() => ({ retryCount: 1, exhausted: false }));
        if (activeUserIdRef.current !== ownerId) return;
        setPendingLogs((prev) =>
          prev.map((p) =>
            p.id === pendingEntry?.id
              ? {
                  ...p,
                  retryCount: retryState.retryCount,
                  lastErrorStatus: res.status,
                  needsAttention: retryState.exhausted ? true : p.needsAttention,
                }
              : p,
          ),
        );
        if (retryState.exhausted) {
          setAttentionBannerDismissed(false);
          showNotice('error', 'Automatic sync paused after repeated temporary errors. Your dose log remains saved on this device.');
        } else {
          showNotice('warning', 'Temporary server issue. Saved on this device and queued to retry automatically.');
        }
        return;
      }

      showNotice('warning', 'Saved on this device. Dose log will sync when connection is restored.');
    } catch (err) {
      if (isTimeoutError(err)) {
        await markEntryOutcomeUnknown(pendingEntry.id, true, ownerId).catch(() => {});
        if (activeUserIdRef.current === ownerId) {
          setPendingLogs((prev) =>
            prev.map((p) => (p.id === pendingEntry?.id ? { ...p, unknownOutcome: true } : p)),
          );
          showNotice(
            'warning',
            'Delivery outcome could not be confirmed due to a timeout. Your dose log remains saved on this device — check Activity History or retry safely.',
          );
        }
        return;
      }
      showNotice('warning', 'Saved on this device. Dose log will sync when connection is restored.');
    } finally {
      if (pendingEntry) releasePendingSync(pendingEntry.id);
    }
  };

  // Explicit user retry for attention-needed or unknown-outcome dose logs
  const handleRetryPendingDose = async (pendingLogId: string) => {
    const ownerId = activeUserIdRef.current;
    if (!ownerId) {
      showNotice('error', 'Authentication identity required to retry synchronization.');
      return;
    }
    setRetryingLogId(pendingLogId);
    try {
      await markEntryAttention(pendingLogId, false, ownerId);
      const syncResult = await syncPendingLogs(ownerId);
      const updatedPending = await getPendingHealthLogs(ownerId);
      if (activeUserIdRef.current !== ownerId) return;
      setPendingLogs(updatedPending.filter((p) => p.type === 'MEDICATION_LOG'));

      if (syncResult.synced > 0) {
        const res = await fetch('/api/medications');
        if (res.ok && activeUserIdRef.current === ownerId) {
          const data = await res.json();
          setMedications(Array.isArray(data) ? data : []);
        }
        showNotice('success', 'Dose log synchronized with the server.');
      } else if (syncResult.unauthorized) {
        showNotice('warning', 'Your session expired. Your dose log remains saved on this device — please sign in again to sync.');
      } else if ((syncResult.unknownOutcome ?? 0) > 0) {
        showNotice('warning', 'Request timed out again; delivery remains unconfirmed and your dose log stays saved locally.');
      } else if (syncResult.offline) {
        showNotice('warning', 'Still offline. Your dose log remains saved on this device.');
      } else {
        setAttentionBannerDismissed(false);
        showNotice('error', 'Could not sync this dose log yet. Your local record remains preserved.');
      }
    } finally {
      setRetryingLogId((current) => (current === pendingLogId ? null : current));
    }
  };

  // Add Medication Submit
  const handleAddMedication = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!addName.trim() || !addDosage.trim()) {
      showNotice('error', 'Medication name and prescribed dosage are required.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/medications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: addName.trim(),
          dosage: addDosage.trim(),
          frequency: addFrequency,
          timesOfDay: addTimesOfDay.trim(),
        }),
      });

      if (res.ok) {
        const created = await res.json();
        setMedications((prev) => [created, ...prev]);
        setAddName('');
        setAddDosage('');
        setAddFrequency('DAILY');
        setAddTimesOfDay('08:00');
        setActiveTab('medications');
        showNotice('success', `Added ${created.name} to your medications.`);
      } else {
        const err = await res.json();
        showNotice('error', err.message || 'Failed to save medication.');
      }
    } catch {
      showNotice('error', 'Network error. Could not connect to server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Archive Medication
  const handleArchiveMedication = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to archive ${name}? Adherence history will be preserved.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/medications/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        setMedications((prev) => prev.filter((m) => m.id !== id));
        showNotice('success', `${name} archived. Historical logs have been preserved.`);
      } else {
        const err = await res.json();
        showNotice('error', err.message || 'Failed to archive medication.');
      }
    } catch {
      showNotice('error', 'Network error. Could not archive medication.');
    }
  };

  // Edit Medication Submit
  const handleUpdateMedication = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingMed) return;

    try {
      const res = await fetch(`/api/medications/${encodeURIComponent(editingMed.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          dosage: editDosage.trim(),
          frequency: editFrequency,
          timesOfDay: editTimesOfDay.trim(),
        }),
      });

      if (res.ok) {
        const updated = await res.json();
        setMedications((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setEditingMed(null);
        showNotice('success', `Updated schedule for ${updated.name}.`);
      } else {
        const err = await res.json();
        showNotice('error', err.message || 'Failed to update medication schedule.');
      }
    } catch {
      showNotice('error', 'Network error. Could not update medication.');
    }
  };

  const dueDosesCount = todayDoses.filter((d) => d.status === 'DUE').length;

  if (role === 'CAREGIVER' || role === 'PROVIDER') {
    return (
      <div className="meds-container">
        <div className="screen-header">
          <h1 className="screen-title">Medication Management</h1>
        </div>
        <div className="status-banner status-banner--info">
          {role === 'PROVIDER'
            ? 'Provider accounts use the read-only dashboard. Medication management is maintained by the warrior.'
            : 'Caregiver medication viewing and dose coordination will be available once caregiver-warrior account linking is activated.'}
        </div>
      </div>
    );
  }

  return (
    <div className="meds-container">
      <div className="screen-header">
        <h1 className="screen-title">Medication Management</h1>
        <p className="screen-subtitle">
           Prioritize today&apos;s schedule and keep a clear record of medication activity.
        </p>
      </div>

      {notice && (
        <div className={`status-banner status-banner--${notice.kind}`} role="status">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <span>{notice.text}</span>
            <button
              type="button"
              className="med-btn-sm"
              aria-label="Dismiss status message"
              onClick={() => setNotice(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Due Doses Foreground In-App Alert Banner */}
      {dueDosesCount > 0 && (
        <div className="meds-reminder-banner meds-reminder-banner--due" role="alert" aria-live="polite">
          <h2 className="meds-reminder-title">
            <MedicationIcon type="clock" /> {dueDosesCount} Medication {dueDosesCount === 1 ? 'Dose is' : 'Doses are'} Due Today
          </h2>
          <p className="meds-reminder-desc">
            You have doses scheduled for today that have not yet been recorded. Please review today&apos;s schedule below.
          </p>
        </div>
      )}

      {/* Reminder settings are available, but do not displace today's medication schedule. */}
      <details className="meds-reminder-disclosure">
        <summary>Reminder delivery settings <span>Review alerts and notifications</span></summary>
        <div className="meds-reminder-banner meds-reminder-banner--delivery" role="region" aria-label="Reminder Delivery Status">
        <h3 className="meds-reminder-title">
          <MedicationIcon type="bell" /> In-App Reminder Status &amp; Background Alerts
        </h3>
        <p className="meds-reminder-desc">
          Due dose alerts are surfaced inside SickleCare+ while the application is active. Background notifications are still being activated; do not depend on them for medication timing. Once enabled, delivery will also depend on network and device support.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
          {/* Status Row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
            {/* Foreground Status (only shown if push unsupported/unconfigured and foreground was enabled) */}
            {notificationPermission === 'granted' && (!pushSupported || serverVapidConfigured === false) && (
              <span className="dose-status-badge dose-status-badge--taken">
                ✓ Foreground Alerts Enabled
              </span>
            )}
            {notificationPermission === 'denied' && (
              <span className="dose-status-badge dose-status-badge--skipped">
                Notifications Blocked in Browser
              </span>
            )}

            {/* Background Status */}
            {!pushSupported && (
              <span className="dose-status-badge dose-status-badge--skipped">
                Web Push Unsupported on this Device
              </span>
            )}
            {pushSupported && serverVapidConfigured === null && (
              <span className="dose-status-badge dose-status-badge--pending">
                Checking reminder settings...
              </span>
            )}
            {pushSupported && serverVapidConfigured === false && (
              <span className="dose-status-badge dose-status-badge--pending">
                Server Push Not Configured
              </span>
            )}
            {pushSupported && serverVapidConfigured === true && !serverDispatchEnabled && (
              <span className="dose-status-badge dose-status-badge--pending" role="status">
                Background Delivery Not Active Yet
              </span>
            )}
            {pushSupported && serverVapidConfigured === true && serverDispatchEnabled && backgroundSubscribed && preferencesEnabled && (
              <span className="dose-status-badge dose-status-badge--taken">
                ✓ Background Reminders Active ({userTimezone})
              </span>
            )}
            {pushSupported && serverVapidConfigured === true && serverDispatchEnabled && (!backgroundSubscribed || !preferencesEnabled) && (
              <span className="dose-status-badge dose-status-badge--skipped">
                Background Reminders Off
              </span>
            )}
          </div>

          {/* Controls Row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            {pushSupported && serverVapidConfigured === true && serverDispatchEnabled && (
              <>
                {!backgroundSubscribed || !preferencesEnabled ? (
                  <button
                    type="button"
                    className="meds-permission-btn"
                    onClick={handleEnableBackgroundReminders}
                    disabled={isPushToggling || notificationPermission === 'denied'}
                    aria-label="Enable Background Medication Reminders"
                  >
                    {isPushToggling ? 'Enabling...' : 'Enable Background Reminders'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="med-btn-sm med-btn-sm--danger"
                    onClick={handleDisableBackgroundReminders}
                    disabled={isPushToggling}
                    aria-label="Disable Background Medication Reminders"
                  >
                    {isPushToggling ? 'Disabling...' : 'Turn Off Background Reminders'}
                  </button>
                )}

                {/* Timezone Selector */}
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <label
                    htmlFor="reminder-timezone-select"
                    style={{ fontSize: '13px', color: 'var(--color-roles-on-surface-variant)', fontWeight: 600 }}
                  >
                    Timezone:
                  </label>
                  <select
                    id="reminder-timezone-select"
                    value={userTimezone}
                    onChange={(e) => handleTimezoneChange(e.target.value)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: '1px solid var(--color-roles-surface-container-highest)',
                      backgroundColor: 'var(--color-roles-surface)',
                      color: 'var(--color-roles-on-surface)',
                      fontSize: '13px',
                    }}
                    aria-label="Select medication reminder timezone"
                  >
                    {!COMMON_TIMEZONES.includes(userTimezone) && (
                      <option value={userTimezone}>{userTimezone} (Detected)</option>
                    )}
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {/* If push unsupported but notification permission default */}
            {(!pushSupported || serverVapidConfigured === false) && notificationPermission === 'default' && (
              <button
                type="button"
                className="meds-permission-btn"
                onClick={handleRequestNotificationPermission}
              >
                Enable In-App Alerts
              </button>
            )}

            {notificationPermission === 'denied' && (
              <span style={{ fontSize: '13px', color: 'var(--color-roles-on-surface-variant)' }}>
                To receive reminders, allow notifications in your browser or Android app settings.
              </span>
            )}
          </div>
        </div>
      </div>
      </details>

      {/* Navigation Tabs */}
      <div className="log-tabs meds-tabs--compact" role="tablist" aria-label="Medication sections">
        <button
          type="button"
          role="tab"
          id="medication-tab-today"
          aria-controls="medication-panel-today"
          aria-selected={activeTab === 'today'}
          tabIndex={activeTab === 'today' ? 0 : -1}
          ref={(element) => { medicationTabRefs.current.today = element; }}
          onKeyDown={(event) => handleMedicationTabKeyDown(event, 'today')}
          className={`log-tab-btn ${activeTab === 'today' ? 'log-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('today')}
        >
          Today&apos;s Schedule {dueDosesCount > 0 ? `(${dueDosesCount})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          id="medication-tab-list"
          aria-controls="medication-panel-list"
          aria-selected={activeTab === 'medications'}
          tabIndex={activeTab === 'medications' ? 0 : -1}
          ref={(element) => { medicationTabRefs.current.medications = element; }}
          onKeyDown={(event) => handleMedicationTabKeyDown(event, 'medications')}
          className={`log-tab-btn ${activeTab === 'medications' ? 'log-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('medications')}
        >
          My Medications ({medications.length})
        </button>
          <button
            type="button"
            role="tab"
            id="medication-tab-add"
            aria-controls="medication-panel-add"
            aria-selected={activeTab === 'add'}
            tabIndex={activeTab === 'add' ? 0 : -1}
            ref={(element) => { medicationTabRefs.current.add = element; }}
            onKeyDown={(event) => handleMedicationTabKeyDown(event, 'add')}
            aria-label="+ Add Medication"
            className={`log-tab-btn medication-add-action ${activeTab === 'add' ? 'log-tab-btn--active' : ''}`}
            onClick={() => setActiveTab('add')}
          >
          + Add
        </button>
      </div>

      {/* Tab 1: Today's Schedule */}
      {activeTab === 'today' && (
         <section id="medication-panel-today" role="tabpanel" aria-labelledby="medication-tab-today" tabIndex={0} aria-label="Today's Scheduled Doses">
          {!attentionBannerDismissed && todayDoses.some((d) => d.status === 'NEEDS_ATTENTION') && (
            <div className="status-banner status-banner--error" role="alert">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                <div>
                  <strong>Action required:</strong> One or more medication dose logs could not be synchronized automatically.
                  Your local records remain safely stored on this device — review the flagged dose below and retry when ready.
                </div>
                <button
                  type="button"
                  className="med-btn-sm"
                  aria-label="Dismiss attention notice"
                  onClick={() => setAttentionBannerDismissed(true)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
          {isLoading ? (
            <p>Loading schedule...</p>
          ) : todayDoses.length === 0 ? (
            <div className="sc-card" style={{ padding: '24px', textAlign: 'center' }}>
              <p style={{ margin: '0 0 12px 0', color: 'var(--color-roles-on-surface-variant)' }}>
                No medication doses scheduled for today.
              </p>
              <button
                type="button"
                className="meds-permission-btn"
                onClick={() => setActiveTab('add')}
              >
                Add Your First Medication
              </button>
            </div>
          ) : (
            <div className="dose-grid">
              {todayDoses.map((dose) => (
                <div key={dose.doseId} className="dose-card">
                  <div className="dose-info">
                    <span className="dose-name">
                      {dose.medicationName} • {dose.dosage}
                    </span>
                    <span className="dose-time">
                      Scheduled: {formatTime12h(dose.scheduledTime)}
                    </span>
                    {dose.status === 'NEEDS_ATTENTION' && (
                      <span className="med-conflict-alert" role="alert">
                        <MedicationIcon type="alert" /> {dose.attentionReason || 'Could not sync automatically. Your local dose log is preserved — check your sign-in or details and retry.'}
                      </span>
                    )}
                    {dose.status === 'UNKNOWN_OUTCOME' && (
                      <span className="med-conflict-alert" role="status">
                        <MedicationIcon type="clock" /> Delivery outcome could not be confirmed. Check Activity History or retry safely without duplicating.
                      </span>
                    )}
                    {dose.needsReview && (
                      <span className="med-conflict-alert" role="alert">
                        <MedicationIcon type="alert" /> Review heuristic: divergent dose statuses recorded within 15 minutes — review recommended
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {dose.status === 'TAKEN' && (
                      <span className="dose-status-badge dose-status-badge--taken">✓ Taken · Synced</span>
                    )}
                    {dose.status === 'SKIPPED' && (
                      <span className="dose-status-badge dose-status-badge--skipped">Skipped · Synced</span>
                    )}
                    {dose.status === 'SNOOZED' && (
                      <span className="dose-status-badge dose-status-badge--snoozed">Snoozed (15m) · Synced</span>
                    )}
                    {dose.status === 'PENDING_SYNC' && (
                      <span className="dose-status-badge dose-status-badge--pending">Pending sync</span>
                    )}
                    {dose.status === 'NEEDS_ATTENTION' && (
                      <span className="dose-status-badge dose-status-badge--attention">Needs attention</span>
                    )}
                    {dose.status === 'UNKNOWN_OUTCOME' && (
                      <span className="dose-status-badge dose-status-badge--unknown">Outcome unconfirmed</span>
                    )}
                    {dose.status === 'DUE' && (
                      <span className="dose-status-badge dose-status-badge--due">Due Now</span>
                    )}
                    {dose.status === 'UPCOMING' && (
                      <span className="dose-status-badge">Upcoming</span>
                    )}

                    {(dose.status === 'NEEDS_ATTENTION' || dose.status === 'UNKNOWN_OUTCOME') && dose.pendingLogId && (
                      <button
                        type="button"
                        className="med-btn-sm"
                        disabled={retryingLogId === dose.pendingLogId}
                        onClick={() => void handleRetryPendingDose(dose.pendingLogId as string)}
                        aria-label={`Retry syncing ${dose.medicationName} at ${dose.scheduledTime}`}
                      >
                        {retryingLogId === dose.pendingLogId
                          ? 'Retrying...'
                          : dose.status === 'UNKNOWN_OUTCOME'
                            ? 'Retry safely'
                            : 'Retry sync'}
                      </button>
                    )}

                    {/* Quick Logging Action Buttons */}
                    {(dose.status === 'DUE' || dose.status === 'UPCOMING' || dose.status === 'SNOOZED') && (
                      <div className="dose-actions">
                        <button
                          type="button"
                          className="dose-action-btn dose-action-btn--take"
                          onClick={() => handleLogDose(dose.medicationId, dose.scheduledTime, 'TAKEN')}
                          aria-label={`Mark ${dose.medicationName} at ${dose.scheduledTime} as taken`}
                        >
                          Take
                        </button>
                        <button
                          type="button"
                          className="dose-action-btn dose-action-btn--skip"
                          onClick={() => handleLogDose(dose.medicationId, dose.scheduledTime, 'SKIPPED')}
                          aria-label={`Mark ${dose.medicationName} at ${dose.scheduledTime} as skipped`}
                        >
                          Skip
                        </button>
                        <button
                          type="button"
                          className="dose-action-btn dose-action-btn--snooze"
                          onClick={() => handleLogDose(dose.medicationId, dose.scheduledTime, 'SNOOZED')}
                          aria-label={`Snooze ${dose.medicationName} for 15 minutes`}
                        >
                          Snooze
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Active Medications List */}
      {activeTab === 'medications' && (
         <section id="medication-panel-list" role="tabpanel" aria-labelledby="medication-tab-list" tabIndex={0} aria-label="Active Medications">
          {medications.length === 0 ? (
            <div className="sc-card" style={{ padding: '24px', textAlign: 'center' }}>
              <p style={{ margin: '0 0 12px 0', color: 'var(--color-roles-on-surface-variant)' }}>
                You have not added any medications yet.
              </p>
              <button
                type="button"
                className="meds-permission-btn"
                onClick={() => setActiveTab('add')}
              >
                + Add Medication
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {medications.map((med) => {
                const logsCount = med.logs ? med.logs.length : 0;
                const takenCount = med.logs ? med.logs.filter((l) => l.status === 'TAKEN').length : 0;
                const skippedCount = med.logs ? med.logs.filter((l) => l.status === 'SKIPPED').length : 0;
                const snoozedCount = med.logs ? med.logs.filter((l) => l.status === 'SNOOZED').length : 0;

                return (
                  <div key={med.id} className="med-card">
                    <div className="med-card-header">
                      <div>
                        <h2 className="med-card-title">{med.name}</h2>
                        <p className="med-card-dosage">{med.dosage}</p>
                        <span className="med-card-frequency">
                          {FREQUENCY_LABELS[med.frequency] || med.frequency}
                        </span>
                        {med.timesOfDay && (
                          <p className="med-card-times">
                            Times: {med.timesOfDay.split(',').map(formatTime12h).join(', ')}
                          </p>
                        )}
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <span style={{ fontSize: '12px', color: 'var(--color-roles-on-surface-variant)', display: 'block' }}>
                          Recorded Activity:
                        </span>
                        {logsCount > 0 ? (
                          <div style={{ fontSize: '13px', color: 'var(--color-roles-on-surface)', marginTop: '2px' }}>
                            <span style={{ fontWeight: 700, color: 'var(--color-roles-primary)' }}>{takenCount} Taken</span>
                            {skippedCount > 0 && <span style={{ marginLeft: '4px' }}>• {skippedCount} Skipped</span>}
                            {snoozedCount > 0 && <span style={{ marginLeft: '4px' }}>• {snoozedCount} Snoozed</span>}
                            <span style={{ display: 'block', fontSize: '11px', color: 'var(--color-roles-on-surface-variant)', marginTop: '2px' }}>
                              ({logsCount} recent log{logsCount === 1 ? '' : 's'})
                            </span>
                          </div>
                        ) : (
                          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-roles-on-surface-variant)' }}>
                            No entries yet
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="med-actions-row">
                      <button
                        type="button"
                        className="med-btn-sm"
                        onClick={() => {
                          setEditingMed(med);
                          setEditName(med.name);
                          setEditDosage(med.dosage);
                          setEditFrequency(med.frequency as MedicationFrequency);
                          setEditTimesOfDay(med.timesOfDay || '');
                        }}
                      >
                        ✏️ Edit Schedule
                      </button>
                      <button
                        type="button"
                        className="med-btn-sm"
                        onClick={() => {
                          setHistoryMedId(historyMedId === med.id ? null : med.id);
                        }}
                      >
                        📋 {historyMedId === med.id ? 'Hide History' : 'Activity History'}
                      </button>
                      <button
                        type="button"
                        className="med-btn-sm med-btn-sm--danger"
                        onClick={() => handleArchiveMedication(med.id, med.name)}
                      >
                        Archive
                      </button>
                    </div>

                    {/* Inline History Display */}
                    {historyMedId === med.id && (
                      <div style={{ marginTop: '12px', borderTop: '1px solid var(--color-roles-surface-container-highest)', paddingTop: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <h3 style={{ fontSize: '14px', margin: 0 }}>Recent Recorded Activity</h3>
                          <span style={{ fontSize: '11px', color: 'var(--color-roles-on-surface-variant)' }}>
                            Showing up to {Math.min(med.logs?.length || 0, 20)} recent entries (not a scheduled adherence rate)
                          </span>
                        </div>
                        {med.logs && med.logs.length > 0 ? (
                          med.logs.slice(0, 20).map((l) => (
                            <div key={l.id} className="med-history-item">
                              <div>
                                <span style={{ fontWeight: 600 }}>{l.status}</span>
                                {l.needsReview && (
                                  <span className="med-conflict-alert" style={{ marginLeft: '8px' }}>
                                    Needs Review
                                  </span>
                                )}
                              </div>
                              <span style={{ color: 'var(--color-roles-on-surface-variant)', fontSize: '12px' }}>
                                {new Date(l.loggedAt).toLocaleString()}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p style={{ fontSize: '13px', color: 'var(--color-roles-on-surface-variant)' }}>
                            No dose logs recorded yet.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Add Medication Form */}
      {activeTab === 'add' && (
        <section id="medication-panel-add" role="tabpanel" aria-labelledby="medication-tab-add" tabIndex={0} aria-label="Add Medication Form">
          <form className="sc-card log-form" onSubmit={handleAddMedication}>
            <h2 className="sc-card-title">Add Prescribed Medication</h2>
            <p className="screen-subtitle">
              Enter the exact medication name and dosage as prescribed by your doctor.
            </p>

            <div className="status-banner status-banner--info" style={{ margin: '0' }}>
              <p style={{ margin: 0, fontSize: '13px' }}>
                <MedicationIcon type="info" /> <strong>Safety Notice:</strong> SickleCare+ never prescribes, calculates, or changes medication dosages. All changes must be explicitly entered by you.
              </p>
            </div>

            <div>
              <label className="sc-label" htmlFor="medName">
                Medication Name *
              </label>
              <input
                id="medName"
                className="sc-input"
                type="text"
                placeholder="e.g. Hydroxyurea, Penicillin VK, Folic Acid"
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="sc-label" htmlFor="medDosage">
                Prescribed Dosage / Instructions *
              </label>
              <input
                id="medDosage"
                className="sc-input"
                type="text"
                placeholder="e.g. 500 mg, 1 tablet, 10 ml"
                value={addDosage}
                onChange={(e) => setAddDosage(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="sc-label" htmlFor="medFrequency">
                Frequency *
              </label>
              <select
                id="medFrequency"
                className="sc-input"
                value={addFrequency}
                onChange={(e) => {
                  const freq = e.target.value as MedicationFrequency;
                  setAddFrequency(freq);
                  if (freq === 'DAILY') setAddTimesOfDay('08:00');
                  else if (freq === 'TWICE_DAILY') setAddTimesOfDay('08:00, 20:00');
                  else if (freq === 'THREE_TIMES_DAILY') setAddTimesOfDay('08:00, 14:00, 20:00');
                  else if (freq === 'AS_NEEDED') setAddTimesOfDay('');
                }}
              >
                {MEDICATION_FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCY_LABELS[f] || f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="sc-label" htmlFor="medTimes">
                Dose Times (24h format, comma-separated)
              </label>
              <input
                id="medTimes"
                className="sc-input"
                type="text"
                placeholder="e.g. 08:00 or 08:00, 20:00"
                value={addTimesOfDay}
                onChange={(e) => setAddTimesOfDay(e.target.value)}
              />
              <span style={{ fontSize: '12px', color: 'var(--color-roles-on-surface-variant)' }}>
                Times are interpreted in your local device timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).
              </span>
            </div>

            <button type="submit" className="sc-btn sc-btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : 'Save Medication'}
            </button>
          </form>
        </section>
      )}

      {/* Edit Modal Dialog */}
      {editingMed && (
        <div
          className="sos-modal-overlay"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingMed(null);
          }}
        >
          <div
            className="sos-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-med-title"
          >
            <div className="sos-modal-header">
              <h2 id="edit-med-title" className="sos-modal-title">
                Edit Schedule: {editingMed.name}
              </h2>
              <button
                type="button"
                className="sos-modal-close-btn"
                aria-label="Close edit dialog"
                onClick={() => setEditingMed(null)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUpdateMedication} className="log-form" style={{ padding: '16px' }}>
              <div>
                <label className="sc-label" htmlFor="editMedName">
                  Medication Name
                </label>
                <input
                  id="editMedName"
                  className="sc-input"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="sc-label" htmlFor="editMedDosage">
                  Prescribed Dosage
                </label>
                <input
                  id="editMedDosage"
                  className="sc-input"
                  type="text"
                  value={editDosage}
                  onChange={(e) => setEditDosage(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="sc-label" htmlFor="editMedFrequency">
                  Frequency
                </label>
                <select
                  id="editMedFrequency"
                  className="sc-input"
                  value={editFrequency}
                  onChange={(e) => setEditFrequency(e.target.value as MedicationFrequency)}
                >
                  {MEDICATION_FREQUENCIES.map((f) => (
                    <option key={f} value={f}>
                      {FREQUENCY_LABELS[f] || f}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="sc-label" htmlFor="editMedTimes">
                  Dose Times (comma-separated HH:MM)
                </label>
                <input
                  id="editMedTimes"
                  className="sc-input"
                  type="text"
                  value={editTimesOfDay}
                  onChange={(e) => setEditTimesOfDay(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                <button type="submit" className="sc-btn sc-btn-primary">
                  Update Schedule
                </button>
                <button
                  type="button"
                  className="sc-btn"
                  onClick={() => setEditingMed(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
