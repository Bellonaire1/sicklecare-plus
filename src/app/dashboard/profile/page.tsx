'use client';

import ThemePreferences from '@/components/ThemePreferences';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import ButtonSpinner from '@/components/ButtonSpinner';
import MedicalIdEditor from '@/components/MedicalIdEditor';
import EmergencyContactsManager from '@/components/EmergencyContactsManager';
import {
  isOfflineMedicalIdOptedIn,
  setOfflineMedicalIdOptIn,
  saveLocalMedicalId,
  clearLocalMedicalId,
} from '@/lib/offline/medicalId';
import { setActiveUserId, countPendingHealthLogs, clearLocalHealthLogs } from '@/lib/offline/healthLogs';
import '../screens.css';
import { requestWelcomeTourReplay } from '@/lib/welcomeTour';
import { logoutWithCsrf } from '@/lib/auth/client-csrf';

interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relation: string;
}

interface MedicalIdData {
  bloodType?: string | null;
  allergies?: string | null;
  baselineHb?: number | null;
  physicianName?: string | null;
  physicianPhone?: string | null;
}

interface MeResponse {
  id: string;
  email: string;
  name: string;
  role: string;
  emailVerified: boolean;
  medicalId?: MedicalIdData | null;
  emergencyContacts?: EmergencyContact[];
}

const ACCOUNT_ERASURE_RECOVERY_KEY = 'sc_account_erasure_recovery';

interface AccountErasureRecovery {
  warriorId: string;
  serverDeleted: boolean;
}

function writeAccountErasureRecovery(warriorId: string, serverDeleted: boolean): boolean {
  if (!warriorId.trim()) return false;
  const marker: AccountErasureRecovery = { warriorId, serverDeleted };
  try {
    localStorage.setItem(ACCOUNT_ERASURE_RECOVERY_KEY, JSON.stringify(marker));
    const stored = localStorage.getItem(ACCOUNT_ERASURE_RECOVERY_KEY);
    if (!stored) return false;
    const parsed = JSON.parse(stored) as Partial<AccountErasureRecovery>;
    return parsed.warriorId === warriorId && parsed.serverDeleted === serverDeleted;
  } catch {
    return false;
  }
}

function clearAccountErasureRecovery(): boolean {
  try {
    localStorage.removeItem(ACCOUNT_ERASURE_RECOVERY_KEY);
    return localStorage.getItem(ACCOUNT_ERASURE_RECOVERY_KEY) === null;
  } catch {
    return false;
  }
}

function roleLabel(role: string): string {
  if (role === 'WARRIOR') return 'Warrior (Patient)';
  if (role === 'CAREGIVER') return 'Caregiver';
  if (role === 'PROVIDER') return 'Healthcare Provider';
  return role;
}

function ProfileSectionIcon({ type }: { type: 'account' | 'medical' | 'offline' | 'privacy' }): React.JSX.Element {
  const shared = { viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false };
  if (type === 'medical') return <svg {...shared}><path d="M7 3h10v18H7z" /><path d="M9 7h6M9 11h6M9 15h3" /></svg>;
  if (type === 'offline') return <svg {...shared}><path d="M5 18a7 7 0 0 1 14 0" /><path d="M12 4v10M9 11l3 3 3-3" /></svg>;
  if (type === 'privacy') return <svg {...shared}><path d="M12 3 5 6v5c0 4.5 3 7.8 7 10 4-2.2 7-5.5 7-10V6l-7-3Z" /><path d="M9 12h6M12 9v6" /></svg>;
  return <svg {...shared}><circle cx="12" cy="8" r="3" /><path d="M5 20c.7-3.2 3.1-5 7-5s6.3 1.8 7 5" /></svg>;
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<MeResponse | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [notice, setNotice] = useState<{ kind: string; text: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isErasing, setIsErasing] = useState(false);
  const [isEditingMedicalId, setIsEditingMedicalId] = useState(false);
  const [isOfflineOptedIn, setIsOfflineOptedIn] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const [erasureCleanupFailure, setErasureCleanupFailure] = useState<{
    warriorId: string;
    error: string;
  } | null>(null);
  const [isRetryingErasureCleanup, setIsRetryingErasureCleanup] = useState(false);

  useEffect(() => {
    let current = true;
    fetch('/api/users/me')
      .then(async (res) => {
        if (!current) return null;
        if (res.status === 401 || res.status === 403) {
          router.push('/auth?mode=login');
          return null;
        }
        if (!res.ok) throw new Error('Profile unavailable');
        return res.json();
      })
      .then((data) => {
        if (!current || !data) return;
        setProfile(data);
        setLoadState('ready');
        setActiveUserId(data.id);
        if (data.role === 'WARRIOR') {
          const optedIn = isOfflineMedicalIdOptedIn(data.id);
          setIsOfflineOptedIn(optedIn);
          if (optedIn && data.medicalId) {
            saveLocalMedicalId({
              warriorId: data.id,
              name: data.name,
              bloodType: data.medicalId.bloodType,
              allergies: data.medicalId.allergies || 'Not provided',
              baselineHb: data.medicalId.baselineHb,
              physicianName: data.medicalId.physicianName,
              physicianPhone: data.medicalId.physicianPhone,
              emergencyContacts: data.emergencyContacts || [],
            }).catch(() => undefined);
          }
        }
      })
      .catch(() => { if (current) setLoadState('error'); });
    return () => { current = false; };
  }, [router, retryAttempt]);

  const showNotice = (kind: string, text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 6000);
  };

  const handleToggleOfflineOptIn = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = e.target.checked;
    if (!profile) return;

    if (nextVal) {
      setClearError(null);
      const optInSuccess = setOfflineMedicalIdOptIn(profile.id, true);
      if (!optInSuccess) {
        showNotice('error', 'Could not enable offline storage on this device.');
        return;
      }
      setIsOfflineOptedIn(true);
      if (profile.medicalId) {
        const saveRes = await saveLocalMedicalId({
          warriorId: profile.id,
          name: profile.name,
          bloodType: profile.medicalId.bloodType,
          allergies: profile.medicalId.allergies || 'Not provided',
          baselineHb: profile.medicalId.baselineHb,
          physicianName: profile.medicalId.physicianName,
          physicianPhone: profile.medicalId.physicianPhone,
          emergencyContacts: profile.emergencyContacts || [],
        });
        if (!saveRes.success) {
          showNotice('error', `Offline storage enabled, but caching failed: ${saveRes.error}`);
          return;
        }
      }
      showNotice('success', 'Offline Medical ID storage enabled on this device.');
    } else {
      setIsClearing(true);
      const clearRes = await clearLocalMedicalId(profile.id);
      setIsClearing(false);
      if (!clearRes.success) {
        setClearError(clearRes.error || 'Failed to remove offline records');
        // Do not falsely report success; keep box checked so user can retry
        setIsOfflineOptedIn(true);
        showNotice('error', `Could not completely remove cached data: ${clearRes.error}. Please retry.`);
        return;
      }
      setClearError(null);
      setIsOfflineOptedIn(false);
      showNotice('info', 'Offline Medical ID removed from this device.');
    }
  };

  const handleRetryClear = async () => {
    if (!profile) return;
    setIsClearing(true);
    const clearRes = await clearLocalMedicalId(profile.id);
    setIsClearing(false);
    if (!clearRes.success) {
      setClearError(clearRes.error || 'Failed to remove offline records');
      showNotice('error', `Retry failed: ${clearRes.error}. Please try again.`);
      return;
    }
    setClearError(null);
    setIsOfflineOptedIn(false);
    showNotice('info', 'Offline Medical ID removed from this device.');
  };

  const handleExport = async () => {
    setIsExporting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/users/me/export');
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sickle-care-plus-export-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      showNotice('success', 'Your data export has been downloaded.');
    } catch {
      showNotice('error', 'Could not export your data right now. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleErase = async () => {
    const confirmed = window.confirm(
      'This will permanently erase your account and ALL of your health data. This cannot be undone. Continue?'
    );
    if (!confirmed) return;

    const warriorId = profile?.id?.trim();
    if (!warriorId) {
      showNotice('error', 'Account erasure cannot continue because the authenticated owner identity is unavailable. No server or local data was changed.');
      return;
    }

    setIsErasing(true);
    setNotice(null);
    setErasureCleanupFailure(null);
    if (!writeAccountErasureRecovery(warriorId, false)) {
      setIsErasing(false);
      showNotice('error', 'Account erasure cannot safely start because device recovery storage is unavailable. No server data was changed. Please enable browser storage or contact support for manual recovery guidance.');
      return;
    }
    try {
      const res = await fetch('/api/users/me', { method: 'DELETE' });
      if (res.ok) {
        // Clear local Medical ID and local queued health logs for this user
        setActiveUserId(null);

        if (!writeAccountErasureRecovery(warriorId, true)) {
          setErasureCleanupFailure({
            warriorId,
            error: 'Server deletion succeeded, but device recovery status could not be confirmed. Do not clear browser storage globally; contact support for manual recovery guidance.',
          });
          return;
        }

        const [medIdClear, logsClear] = await Promise.all([
          clearLocalMedicalId(warriorId),
          clearLocalHealthLogs(warriorId),
        ]);

        const failures: string[] = [];
        if (!medIdClear.success) {
          failures.push(`Medical ID: ${medIdClear.error || 'Failed to clear'}`);
        }
        if (!logsClear.success) {
          failures.push(`Health Logs: ${logsClear.error || 'Failed to clear'}`);
        }

        if (failures.length > 0) {
          // Do NOT silently redirect. Inform the user honestly that server account is deleted
          // but local sensitive records still reside on this browser.
          setErasureCleanupFailure({
            warriorId,
            error: failures.join('; '),
          });
        } else {
          if (!clearAccountErasureRecovery()) {
            setErasureCleanupFailure({
              warriorId,
              error: 'Local records were cleared, but the recovery marker could not be confirmed as removed. Contact support before clearing browser storage manually.',
            });
          } else {
            router.push('/auth?mode=register');
          }
        }
      } else {
        clearAccountErasureRecovery();
        const data = await res.json().catch(() => ({}));
        showNotice('error', data.message || 'Could not erase your account. Please try again.');
      }
    } catch {
      showNotice('error', 'Network error. Please try again.');
    } finally {
      setIsErasing(false);
    }
  };

  const handleRetryErasureCleanup = async () => {
    if (!erasureCleanupFailure) return;
    setIsRetryingErasureCleanup(true);
    const targetWarriorId = erasureCleanupFailure.warriorId;
    try {
      const [medIdClear, logsClear] = await Promise.all([
        clearLocalMedicalId(targetWarriorId),
        clearLocalHealthLogs(targetWarriorId),
      ]);

      const failures: string[] = [];
      if (!medIdClear.success) {
        failures.push(`Medical ID: ${medIdClear.error || 'Failed to clear'}`);
      }
      if (!logsClear.success) {
        failures.push(`Health Logs: ${logsClear.error || 'Failed to clear'}`);
      }

      if (failures.length > 0) {
        setErasureCleanupFailure({
          warriorId: targetWarriorId,
          error: failures.join('; '),
        });
      } else {
        if (!clearAccountErasureRecovery()) {
          setErasureCleanupFailure({
            warriorId: targetWarriorId,
            error: 'Local records were cleared, but the recovery marker could not be confirmed as removed. Contact support before clearing browser storage manually.',
          });
        } else {
          setErasureCleanupFailure(null);
          router.push('/auth?mode=register');
        }
      }
    } catch (err: unknown) {
      setErasureCleanupFailure({
        warriorId: targetWarriorId,
        error: err instanceof Error ? err.message : 'Unknown local cleanup error',
      });
    } finally {
      setIsRetryingErasureCleanup(false);
    }
  };

  const handleLogout = async () => {
    const warriorId = profile?.id;
    // Check if unsynced health records exist locally before logging out
    const unsyncedCount = warriorId ? await countPendingHealthLogs(warriorId) : 0;
    if (unsyncedCount > 0) {
      const proceed = window.confirm(
        `You have ${unsyncedCount} unsynced health record(s) saved on this device. They will be safely preserved on this device and will sync the next time you sign in to this account. Sign out now?`
      );
      if (!proceed) return;
    }

    try {
      await logoutWithCsrf();
      setActiveUserId(null);
      // Do NOT delete pending health logs on logout — preserve them for recovery.
      if (warriorId) {
        const clearResult = await clearLocalMedicalId(warriorId);
        if (!clearResult.success) console.error('Failed to clear offline medical ID cache on logout:', clearResult.error);
      }
      router.push('/auth?mode=login');
    } catch (error) {
      showNotice('error', error instanceof Error ? `${error.message} Try again.` : 'Sign out failed. Please try again.');
    }
  };

  const handleReplayTour = () => {
    if (!profile) return;
    if (requestWelcomeTourReplay(profile.id)) {
      router.push('/dashboard');
    } else {
      showNotice('error', 'The welcome tour could not be reset on this device. Check browser storage and try again.');
    }
  };

  if (!profile || loadState !== 'ready') {
    return (
      <div className="profile-page">
        <div className="screen-header"><h1 className="screen-title">Profile</h1></div>
        {loadState === 'error' ? (
          <div className="sc-card" role="alert">
            <h2 className="sc-card-title">Profile unavailable</h2>
            <p className="screen-subtitle">Check your connection and try again.</p>
            <button type="button" className="sc-btn sc-btn--primary" onClick={() => { setLoadState('loading'); setRetryAttempt(n => n + 1); }}>Try again</button>
          </div>
        ) : <p className="screen-subtitle" role="status" aria-busy="true">Loading your profile…</p>}
      </div>
    );
  }

  const isWarrior = profile.role === 'WARRIOR';

  return (
    <div className="profile-page" role="region" aria-labelledby="profile-page-title">
      <div className="screen-header">
        <h1 id="profile-page-title" className="screen-title">Profile</h1>
        <p className="screen-subtitle">Your account, emergency information, and data controls.</p>
      </div>
      {notice && <div className={`status-banner status-banner--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</div>}

      {erasureCleanupFailure && (
        <div
          role="alert"
          aria-live="assertive"
          style={{
            marginBottom: 'var(--spacing-collection-medium-spacing, 16px)',
            padding: '16px',
            borderRadius: '8px',
            backgroundColor: 'var(--color-roles-error-container, #FFEDEA)',
            color: 'var(--color-roles-on-error-container, #410002)',
            border: '1px solid #BA1A1A',
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '1rem', marginBottom: '8px' }}>
            Account Erased on Server — Device Cleanup Incomplete
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: '0.9rem', lineHeight: 1.4 }}>
             Server-side account deletion was confirmed. However, clearing your cached offline records on this browser encountered an error ({erasureCleanupFailure.error}). Sensitive records may still remain in local storage on this device until cleanup finishes.
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="sc-btn sc-btn--primary"
              style={{ backgroundColor: '#BA1A1A', borderColor: '#BA1A1A', color: '#FFFFFF' }}
              disabled={isRetryingErasureCleanup}
              onClick={handleRetryErasureCleanup}
            >
              {isRetryingErasureCleanup && <ButtonSpinner />}
              {isRetryingErasureCleanup ? 'Retrying cleanup…' : 'Retry Device Cleanup'}
            </button>
            <button
              type="button"
              className="sc-btn sc-btn--outline"
              onClick={() => router.push('/auth?mode=register')}
            >
              Leave Anyway
            </button>
          </div>
        </div>
      )}

      <div className="sc-card">
         <h2 className="sc-card-title profile-section-heading"><ProfileSectionIcon type="account" />Account</h2>
        <div className="profile-row">
          <span className="profile-row-label">Name</span>
          <span className="profile-row-value">{profile.name}</span>
        </div>
        <div className="profile-row">
          <span className="profile-row-label">Email</span>
          <span className="profile-row-value">{profile.email}</span>
        </div>
        <div className="profile-row">
          <span className="profile-row-label">Role</span>
          <span className="profile-row-value">{roleLabel(profile.role)}</span>
        </div>
        <div className="profile-row">
          <span className="profile-row-label">Email verified</span>
          <span className="profile-row-value">{profile.emailVerified ? 'Yes' : 'No'}</span>
        </div>
      </div>

      {isWarrior && (
        <>
          <div
            className="profile-medical-id-heading"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              margin: 'var(--spacing-collection-large-spacing) 0 var(--spacing-collection-small-spacing) 0',
            }}
          >
             <h2 className="profile-section-title profile-section-heading" style={{ margin: 0 }}><ProfileSectionIcon type="medical" />Emergency Medical ID</h2>
            {!isEditingMedicalId && (
              <div className="profile-medical-id-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <Link
                  href="/emergency/medical-id"
                  className="sc-btn sc-btn--outline"
                  style={{ fontSize: '12px', padding: '6px 12px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  aria-label="View Emergency Medical ID Card"
                >
                  View Card
                </Link>
                {profile.medicalId && (
                  <button
                    type="button"
                    className="sc-btn sc-btn--outline"
                    style={{ fontSize: '12px', padding: '6px 12px' }}
                    onClick={() => setIsEditingMedicalId(true)}
                    aria-label="Edit Medical ID"
                  >
                    Edit
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="medical-id-card">
            {isEditingMedicalId ? (
              <MedicalIdEditor
                initialData={profile.medicalId}
                onSaveSuccess={(updated) => {
                  setProfile((prev) => {
                    if (!prev) return null;
                    const newProfile = { ...prev, medicalId: updated };
                    if (isOfflineOptedIn) {
                      saveLocalMedicalId({
                        warriorId: prev.id,
                        name: prev.name,
                        bloodType: updated.bloodType,
                        allergies: updated.allergies || 'Not provided',
                        baselineHb: updated.baselineHb,
                        physicianName: updated.physicianName,
                        physicianPhone: updated.physicianPhone,
                        emergencyContacts: prev.emergencyContacts || [],
                      }).catch(() => undefined);
                    }
                    return newProfile;
                  });
                  setIsEditingMedicalId(false);
                  showNotice('success', 'Emergency Medical ID saved successfully.');
                }}
                onCancel={() => setIsEditingMedicalId(false)}
              />
            ) : profile.medicalId ? (
              <>
                <div className="profile-row">
                  <span className="profile-row-label">Blood type</span>
                  <span className="profile-row-value">{profile.medicalId.bloodType || '—'}</span>
                </div>
                <div className="profile-row">
                  <span className="profile-row-label">Allergies</span>
                  <span className="profile-row-value">{profile.medicalId.allergies || '—'}</span>
                </div>
                <div className="profile-row">
                  <span className="profile-row-label">Baseline Hb (g/dL)</span>
                  <span className="profile-row-value">{profile.medicalId.baselineHb ?? '—'}</span>
                </div>
                <div className="profile-row">
                  <span className="profile-row-label">Physician</span>
                  <span className="profile-row-value">
                    {profile.medicalId.physicianName || '—'}
                    {profile.medicalId.physicianPhone ? ` (${profile.medicalId.physicianPhone})` : ''}
                  </span>
                </div>
              </>
            ) : (
              <div>
                <p className="medical-id-missing" style={{ marginBottom: '12px' }}>
                   No medical details added yet. Add details you choose to keep available on your Medical ID during an emergency.
                </p>
                <button
                  type="button"
                  className="sc-btn sc-btn--primary"
                  style={{ fontSize: '13px', padding: '8px 14px' }}
                  onClick={() => setIsEditingMedicalId(true)}
                  aria-label="Set up Medical ID"
                >
                   Complete Medical ID
                </button>
              </div>
            )}
          </div>

          <EmergencyContactsManager
            contacts={profile.emergencyContacts || []}
            onContactsChange={(updated) => {
              setProfile((prev) => {
                if (!prev) return null;
                const newProfile = { ...prev, emergencyContacts: updated };
                if (isOfflineOptedIn && prev.medicalId) {
                  saveLocalMedicalId({
                    warriorId: prev.id,
                    name: prev.name,
                    bloodType: prev.medicalId.bloodType,
                    allergies: prev.medicalId.allergies || 'Not provided',
                    baselineHb: prev.medicalId.baselineHb,
                    physicianName: prev.medicalId.physicianName,
                    physicianPhone: prev.medicalId.physicianPhone,
                    emergencyContacts: updated,
                  }).catch(() => undefined);
                }
                return newProfile;
              });
            }}
            showNotice={showNotice}
          />

          <div className="sc-card" style={{ marginTop: 'var(--spacing-collection-large-spacing)' }}>
             <h2 className="profile-section-title profile-section-heading" style={{ margin: '0 0 4px 0' }}><ProfileSectionIcon type="offline" />Offline Emergency Access</h2>
            <p className="screen-subtitle" style={{ margin: '0 0 12px 0', fontSize: '0.875rem' }}>
              Keep a local copy of your Emergency Medical ID on this device so it can be viewed during a network outage.
            </p>

            <label
              htmlFor="offlineMedicalIdOptIn"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                cursor: 'pointer',
                padding: '8px 0',
              }}
            >
              <input
                id="offlineMedicalIdOptIn"
                type="checkbox"
                checked={isOfflineOptedIn}
                disabled={isClearing}
                onChange={handleToggleOfflineOptIn}
                style={{
                  width: '18px',
                  height: '18px',
                  accentColor: 'var(--color-roles-primary)',
                  cursor: 'pointer',
                }}
              />
              <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                Save Medical ID offline on this device
              </span>
            </label>

            <div
              style={{
                marginTop: '10px',
                padding: '10px 12px',
                borderRadius: '8px',
                backgroundColor: 'var(--color-roles-surface-variant, #f0f4f4)',
                fontSize: '0.8rem',
                color: 'var(--color-roles-on-surface-variant, #49454F)',
                lineHeight: 1.4,
              }}
            >
              <strong style={{ display: 'block', marginBottom: '2px' }}>Device Privacy Disclosure</strong>
              Saved locally in this browser. Anyone with physical access to this unlocked device can view your blood group, allergies, baseline hemoglobin, and emergency contacts. Do not enable on shared or public computers. Offline cache is supplementary and not guaranteed emergency access.
            </div>

            {clearError && (
              <div
                style={{
                  marginTop: '10px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--color-roles-error-container, #FFEDEA)',
                  color: 'var(--color-roles-on-error-container, #410002)',
                  fontSize: '0.85rem',
                }}
              >
                <p style={{ margin: '0 0 6px 0' }}>
                  <strong>Removal Failed:</strong> Cached medical data could not be fully deleted ({clearError}).
                </p>
                <button
                  type="button"
                  className="sc-btn sc-btn--outline"
                  style={{ fontSize: '12px', padding: '4px 10px', borderColor: 'currentColor', color: 'inherit' }}
                  disabled={isClearing}
                  onClick={handleRetryClear}
                  aria-label="Retry removing offline data"
                >
                  {isClearing ? 'Retrying…' : 'Retry Removal'}
                </button>
              </div>
            )}
          </div>
        </>
      )}

      <ThemePreferences />

      {isWarrior && (
        <div className="sc-card profile-tour-card">
          <h2 className="sc-card-title">Welcome tour</h2>
          <p className="screen-subtitle">Learn where to find health logs, care tools and emergency options.</p>
          <button type="button" className="sc-btn sc-btn--outline" onClick={handleReplayTour}>Replay app tour</button>
          <p className="profile-tour-card__note">Tour progress is saved in this browser.</p>
        </div>
      )}

       <h2 className="profile-section-title profile-section-heading"><ProfileSectionIcon type="privacy" />Data &amp; Privacy</h2>
      <div className="sc-card">
         <p className="screen-subtitle" style={{ marginBottom: 'var(--spacing-collection-medium-spacing)' }}>
           You own your data. Export a copy anytime, or erase your account and all associated records.
         </p>
         <div className="profile-actions">
           <button type="button" className="sc-btn sc-btn--outline profile-action-btn" onClick={handleExport} disabled={isExporting}>
             {isExporting && <ButtonSpinner />}
             {isExporting ? 'Preparing export…' : 'Export My Data'}
           </button>
           <button type="button" className="sc-btn sc-btn--outline profile-action-btn" onClick={handleLogout}>
             Sign Out
           </button>
         </div>
         <div className="profile-danger-zone">
           <p className="profile-danger-zone__title">Danger zone</p>
           <p className="profile-danger-zone__description">Permanently erase your account and associated records. This action cannot be undone.</p>
           <button type="button" className="sc-btn sc-btn--outline profile-action-btn profile-action-btn--danger" onClick={handleErase} disabled={isErasing}>
             {isErasing && <ButtonSpinner />}
             {isErasing ? 'Erasing…' : 'Erase My Account'}
           </button>
         </div>
       </div>
    </div>
  );
}
