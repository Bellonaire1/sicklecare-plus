'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  getLocalMedicalId,
  isOfflineMedicalIdOptedIn,
  saveLocalMedicalId,
  CachedEmergencyContact,
  MEDICAL_ID_SCHEMA_VERSION,
} from '@/lib/offline/medicalId';
import { ACTIVE_USER_ID_KEY } from '@/lib/offline/healthLogs';
import SosButton from '@/components/SosButton';
import '@/app/emergency/medical-id/medical-id-card.css';

export interface MedicalIdCardData {
  warriorId: string;
  name: string | null;
  bloodType: string | null;
  allergies: string | null;
  baselineHb: number | null;
  physicianName: string | null;
  physicianPhone: string | null;
  emergencyContacts: CachedEmergencyContact[];
}

export type ViewState =
  | { status: 'loading' }
  | { status: 'live'; data: MedicalIdCardData }
  | { status: 'cached'; data: MedicalIdCardData; cachedAt: number }
  | { status: 'offline-locked'; message: string }
  | { status: 'no-cache'; message: string }
  | { status: 'corrupted-cache'; message: string }
  | { status: 'unauthenticated'; message: string }
  | { status: 'error'; message: string };

export function formatAllergies(allergies?: string | null): {
  text: string;
  state: 'specific' | 'none-known' | 'not-provided';
} {
  if (!allergies) {
    return { text: 'Not provided', state: 'not-provided' };
  }
  const trimmed = allergies.trim();
  const lower = trimmed.toLowerCase();
  if (lower === 'not provided' || lower === '') {
    return { text: 'Not provided', state: 'not-provided' };
  }
  if (lower === 'no known allergies' || lower === 'none known' || lower === 'none') {
    return { text: 'No known allergies', state: 'none-known' };
  }
  return { text: trimmed, state: 'specific' };
}

export function formatCachedDate(timestamp: number): string {
  try {
    const date = new Date(timestamp);
    return date.toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return new Date(timestamp).toISOString();
  }
}

export function cleanTelUri(phone: string): string {
  return phone.replace(/\s+/g, '');
}

export interface EmergencyMedicalIdCardProps {
  initialVerifiedWarriorId?: string;
}

export default function EmergencyMedicalIdCard({
  initialVerifiedWarriorId,
}: EmergencyMedicalIdCardProps = {}): React.JSX.Element {
  const [viewState, setViewState] = useState<ViewState>({ status: 'loading' });
  const [verifiedWarriorId, setVerifiedWarriorId] = useState<string | null>(initialVerifiedWarriorId || null);
  const verifiedWarriorIdRef = useRef<string | null>(initialVerifiedWarriorId || null);

  const updateVerifiedWarriorId = useCallback((id: string | null) => {
    verifiedWarriorIdRef.current = id;
    setVerifiedWarriorId(id);
  }, []);

  const handleOfflineFallback = useCallback(async (activeWarriorId: string | null) => {
    // If offline identity cannot be authoritatively established, fail safe
    if (!activeWarriorId) {
      setViewState({
        status: 'offline-locked',
        message:
          'Emergency Medical ID is unavailable offline because your identity could not be verified without an active network connection.',
      });
      return;
    }

    // Check if the user has opted in to offline storage
    if (!isOfflineMedicalIdOptedIn(activeWarriorId)) {
      setViewState({
        status: 'no-cache',
        message:
          'Offline Emergency Medical ID storage is disabled or empty on this device. You can opt in through your Profile settings while online.',
      });
      return;
    }

    try {
      const cached = await getLocalMedicalId(activeWarriorId);
      if (!cached) {
        setViewState({
          status: 'no-cache',
          message: 'No offline Medical ID record found on this device.',
        });
        return;
      }

      // Integrity checks
      if (
        cached.schemaVersion !== MEDICAL_ID_SCHEMA_VERSION ||
        typeof cached.allergies !== 'string' ||
        !Array.isArray(cached.emergencyContacts)
      ) {
        setViewState({
          status: 'corrupted-cache',
          message: 'The locally cached Medical ID data is damaged or incompatible with this application version.',
        });
        return;
      }

      setViewState({
        status: 'cached',
        data: {
          warriorId: cached.warriorId,
          name: cached.name || null,
          bloodType: cached.bloodType || null,
          allergies: cached.allergies,
          baselineHb: cached.baselineHb != null ? Number(cached.baselineHb) : null,
          physicianName: cached.physicianName || null,
          physicianPhone: cached.physicianPhone || null,
          emergencyContacts: cached.emergencyContacts,
        },
        cachedAt: cached.cachedAt,
      });
    } catch (err) {
      setViewState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Failed to access local device storage.',
      });
    }
  }, []);

  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let isMounted = true;

    fetch('/api/medical-id')
      .then(async (res) => {
        if (!isMounted) return;
        if (res.ok) {
          const data = await res.json();
          if (!isMounted) return;
          const cardData: MedicalIdCardData = {
            warriorId: data.warriorId,
            name: data.name || data.warrior?.name || null,
            bloodType: data.bloodType || null,
            allergies: data.allergies || null,
            baselineHb: data.baselineHb != null ? Number(data.baselineHb) : null,
            physicianName: data.physicianName || null,
            physicianPhone: data.physicianPhone || null,
            emergencyContacts: Array.isArray(data.emergencyContacts) ? data.emergencyContacts : [],
          };

          updateVerifiedWarriorId(cardData.warriorId);

          if (isOfflineMedicalIdOptedIn(cardData.warriorId)) {
            saveLocalMedicalId({
              warriorId: cardData.warriorId,
              name: cardData.name,
              bloodType: cardData.bloodType,
              allergies: cardData.allergies || 'Not provided',
              baselineHb: cardData.baselineHb,
              physicianName: cardData.physicianName,
              physicianPhone: cardData.physicianPhone,
              emergencyContacts: cardData.emergencyContacts,
            }).catch(() => undefined);
          }

          setViewState({ status: 'live', data: cardData });
          return;
        }

        if (res.status === 401) {
          setViewState({
            status: 'unauthenticated',
            message:
              'Your session has expired or authentication is required. Please sign in to view your Emergency Medical ID.',
          });
          return;
        }

        const errData = await res.json().catch(() => ({}));
        if (!isMounted) return;
        setViewState({
          status: 'error',
          message: errData.message || `Unable to load Emergency Medical ID (status: ${res.status}).`,
        });
      })
      .catch(async () => {
        if (!isMounted) return;
        await handleOfflineFallback(verifiedWarriorIdRef.current);
      });

    return () => {
      isMounted = false;
    };
  }, [reloadCount, handleOfflineFallback, updateVerifiedWarriorId]);

  // Safeguard: Listen for logout, account deletion, or user switch in another tab
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === ACTIVE_USER_ID_KEY) {
        const currentWarriorId = verifiedWarriorIdRef.current;
        if (!e.newValue || (currentWarriorId && e.newValue !== currentWarriorId)) {
          updateVerifiedWarriorId(null);
          setViewState({
            status: 'unauthenticated',
            message:
              'Your session has ended or switched in another window. Please sign in to view your Emergency Medical ID.',
          });
        }
      }
    };

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        try {
          const active = localStorage.getItem(ACTIVE_USER_ID_KEY);
          if (!active && verifiedWarriorIdRef.current) {
            updateVerifiedWarriorId(null);
            setViewState({
              status: 'unauthenticated',
              message: 'Your session has ended. Please sign in to view your Emergency Medical ID.',
            });
          }
        } catch {
          // Ignore localStorage errors
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [updateVerifiedWarriorId]);

  const handleRetry = useCallback(() => {
    setViewState({ status: 'loading' });
    setReloadCount((c) => c + 1);
  }, []);

  return (
    <div className="emergency-card-page">
      <main className="emergency-card-container" aria-label="Emergency Medical ID">
        {/* Navigation Bar */}
        <nav className="emergency-card-nav" aria-label="Card navigation">
          <Link href="/dashboard" className="emergency-card-back-link" aria-label="Return to Dashboard">
            <span aria-hidden="true">&larr;</span> Back to Dashboard
          </Link>
          <Link
            href="/dashboard/profile"
            className="emergency-card-back-link"
            aria-label="Edit Medical ID in Profile"
          >
            Edit in Profile
          </Link>
          <a href="tel:112" className="emergency-card-call-link" aria-label="Call Nigeria emergency services at 112">
            Call 112
          </a>
          <SosButton />
        </nav>

        {/* LOADING STATE */}
        {viewState.status === 'loading' && (
          <div className="emergency-state-card" data-testid="loading-state">
            <div className="emergency-state-icon" aria-hidden="true">
              ⏳
            </div>
            <h1 className="emergency-state-title">Loading Medical ID</h1>
            <p className="emergency-state-desc">Verifying credentials and loading health information...</p>
          </div>
        )}

        {/* UNAUTHENTICATED STATE */}
        {viewState.status === 'unauthenticated' && (
          <div className="emergency-state-card" data-testid="unauthenticated-state">
            <div className="emergency-state-icon" aria-hidden="true">
              🔒
            </div>
            <h1 className="emergency-state-title">Authentication Required</h1>
            <p className="emergency-state-desc">{viewState.message}</p>
            <div className="emergency-state-actions">
              <Link href="/auth?mode=login" className="emergency-btn-primary">
                Sign In
              </Link>
              <button type="button" onClick={handleRetry} className="emergency-btn-outline">
                Retry
              </button>
            </div>
          </div>
        )}

        {/* OFFLINE LOCKED STATE */}
        {viewState.status === 'offline-locked' && (
          <div className="emergency-state-card" data-testid="offline-locked-state">
            <div className="emergency-state-icon" aria-hidden="true">
              📵
            </div>
            <h1 className="emergency-state-title">Offline &mdash; Identity Unavailable</h1>
            <p className="emergency-state-desc">{viewState.message}</p>
            <p className="emergency-state-desc" style={{ fontSize: '0.8125rem' }}>
              To protect sensitive health information, this device does not expose cached medical records without
              verified authentication. Reconnect to the internet and sign in to access your Medical ID.
            </p>
            <div className="emergency-state-actions">
              <button type="button" onClick={handleRetry} className="emergency-btn-primary">
                Check Connection &amp; Retry
              </button>
              <Link href="/dashboard" className="emergency-btn-outline">
                Dashboard
              </Link>
            </div>
          </div>
        )}

        {/* NO CACHE STATE */}
        {viewState.status === 'no-cache' && (
          <div className="emergency-state-card" data-testid="no-cache-state">
            <div className="emergency-state-icon" aria-hidden="true">
              📂
            </div>
            <h1 className="emergency-state-title">No medical details added yet</h1>
            <p className="emergency-state-desc">{viewState.message}</p>
            <div className="emergency-state-actions">
              <button type="button" onClick={handleRetry} className="emergency-btn-primary">
                Retry Connection
              </button>
              <Link href="/dashboard/profile" className="emergency-btn-outline">
                Complete Medical ID
              </Link>
            </div>
          </div>
        )}

        {/* CORRUPTED CACHE STATE */}
        {viewState.status === 'corrupted-cache' && (
          <div className="emergency-state-card" data-testid="corrupted-cache-state">
            <div className="emergency-state-icon" aria-hidden="true">
              ⚠️
            </div>
            <h1 className="emergency-state-title">Damaged Offline Record</h1>
            <p className="emergency-state-desc">{viewState.message}</p>
            <div className="emergency-state-actions">
              <button type="button" onClick={handleRetry} className="emergency-btn-primary">
                Retry Live Connection
              </button>
              <Link href="/dashboard" className="emergency-btn-outline">
                Dashboard
              </Link>
            </div>
          </div>
        )}

        {/* GENERAL ERROR STATE */}
        {viewState.status === 'error' && (
          <div className="emergency-state-card" data-testid="error-state">
            <div className="emergency-state-icon" aria-hidden="true">
              ❌
            </div>
            <h1 className="emergency-state-title">Unable to Load Medical ID</h1>
            <p className="emergency-state-desc">{viewState.message}</p>
            <div className="emergency-state-actions">
              <button type="button" onClick={handleRetry} className="emergency-btn-primary">
                Retry
              </button>
              <Link href="/dashboard" className="emergency-btn-outline">
                Dashboard
              </Link>
            </div>
          </div>
        )}

        {/* LIVE OR CACHED CARD VIEW */}
        {(viewState.status === 'live' || viewState.status === 'cached') && (
          <article className="emergency-card" data-testid="medical-id-card">
            {/* Header / Identity Banner */}
            <header className="emergency-card-header">
              <div className="emergency-card-title-row">
                <h1 className="emergency-card-heading">
                  <span aria-hidden="true">🪪</span> Emergency Medical ID
                </h1>
                {viewState.status === 'live' ? (
                  <span className="emergency-card-badge emergency-card-badge--live" data-testid="badge-live">
                    <span aria-hidden="true">●</span> Live Server Record
                  </span>
                ) : (
                  <span className="emergency-card-badge emergency-card-badge--cached" data-testid="badge-cached">
                    <span aria-hidden="true">⚠️</span> Cached Offline
                  </span>
                )}
              </div>
              <div className="emergency-card-warrior-name" data-testid="warrior-name">
                {viewState.data.name || 'Warrior (Name Not Recorded)'}
              </div>
            </header>

            {/* STALE WARNING BANNER (When showing cached copy) */}
            {viewState.status === 'cached' && (
              <div className="emergency-stale-banner" role="alert" data-testid="stale-warning">
                <strong>Offline Record Notice</strong>
                <div>
                  Last cached on this device: {formatCachedDate(viewState.cachedAt)}. Information may be outdated if
                  changes were made on another device or while online. Reconnect to sync latest information.
                </div>
              </div>
            )}

            {/* Card Content Sections */}
            <div className="emergency-card-body">
              {/* Core Clinical Reference Section */}
              <section className="emergency-card-section" aria-labelledby="section-clinical-heading">
                <h2 id="section-clinical-heading" className="emergency-card-section-title">
                  Clinical Baseline &amp; Blood
                </h2>
                <div className="emergency-data-grid">
                  <div className="emergency-data-item">
                    <span className="emergency-data-label">Blood Group (ABO/Rh)</span>
                    <span className="emergency-data-value" data-testid="blood-type">
                      {viewState.data.bloodType || 'Not recorded'}
                    </span>
                  </div>

                  <div className="emergency-data-item">
                    <span className="emergency-data-label">Baseline Hemoglobin</span>
                    <span className="emergency-data-value" data-testid="baseline-hb">
                      {viewState.data.baselineHb != null ? `${viewState.data.baselineHb} g/dL` : 'Not recorded'}
                    </span>
                  </div>
                </div>
              </section>

              {/* Allergies Section */}
              <section className="emergency-card-section" aria-labelledby="section-allergies-heading">
                <h2 id="section-allergies-heading" className="emergency-card-section-title">
                  Allergies
                </h2>
                <div className="emergency-data-item">
                  <span className="emergency-data-label">Known Allergies</span>
                  <span
                    className="emergency-data-value emergency-data-value--allergies"
                    data-testid="allergies"
                  >
                    {formatAllergies(viewState.data.allergies).text}
                  </span>
                </div>
              </section>

              {/* Physician / Care Team Section */}
              <section className="emergency-card-section" aria-labelledby="section-physician-heading">
                <h2 id="section-physician-heading" className="emergency-card-section-title">
                  Physician &amp; Care Team
                </h2>
                <div className="emergency-data-grid">
                  <div className="emergency-data-item">
                    <span className="emergency-data-label">Physician Name</span>
                    <span className="emergency-data-value" data-testid="physician-name">
                      {viewState.data.physicianName || 'Not recorded'}
                    </span>
                  </div>

                  <div className="emergency-data-item">
                    <span className="emergency-data-label">Physician Phone</span>
                    {viewState.data.physicianPhone ? (
                      <a
                        href={`tel:${cleanTelUri(viewState.data.physicianPhone)}`}
                        className="emergency-phone-link-inline"
                        data-testid="physician-phone"
                        aria-label={`Call physician at ${viewState.data.physicianPhone}`}
                      >
                        <span aria-hidden="true">📞</span> {viewState.data.physicianPhone}
                      </a>
                    ) : (
                      <span className="emergency-data-value" data-testid="physician-phone">
                        Not recorded
                      </span>
                    )}
                  </div>
                </div>
              </section>

              {/* Emergency Contacts Section */}
              <section className="emergency-card-section" aria-labelledby="section-contacts-heading">
                <h2 id="section-contacts-heading" className="emergency-card-section-title">
                  Emergency Contacts
                </h2>
                {viewState.data.emergencyContacts.length > 0 ? (
                  <ul className="emergency-contacts-list" data-testid="emergency-contacts" aria-label="Emergency contacts">
                    {viewState.data.emergencyContacts.map((contact, idx) => (
                      <li key={contact.id || idx} className="emergency-contact-card">
                        <div className="emergency-contact-meta">
                          <span className="emergency-contact-name">{contact.name}</span>
                          <span className="emergency-contact-relation">{contact.relation}</span>
                        </div>
                        <a
                          href={`tel:${cleanTelUri(contact.phone)}`}
                          className="emergency-phone-btn"
                          aria-label={`Call emergency contact ${contact.name} at ${contact.phone}`}
                        >
                          <span aria-hidden="true">📞</span> {contact.phone}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="emergency-notice-text" data-testid="empty-contacts">
                    No emergency contacts registered. You can add emergency contacts in your Profile.
                  </p>
                )}
              </section>

              {/* UX Advisory & Disclaimer Notices */}
              <section className="emergency-notices-section" aria-label="Important notices and disclaimers">
                <p className="emergency-notice-text" data-testid="dialer-notice">
                  <strong>Device Dialer:</strong> Tapping a phone number opens your device&apos;s phone dialer. It does
                  not automatically place a call or dispatch emergency medical services.
                </p>
                <p className="emergency-notice-text" data-testid="disclaimer-notice">
                  <strong>Reference Disclaimer:</strong> This Emergency Medical ID is a user-maintained reference card
                  for informational use during acute care. It is not an official clinical chart, prescription, or
                  hospital dispatch system.
                </p>
                <p className="emergency-notice-text" data-testid="lockscreen-notice">
                  <strong>Device Privacy:</strong> This card is accessible only while this device is unlocked and in
                  active use. It is not accessible from the device lock screen.
                </p>
              </section>

              {/* Card Actions Footer */}
              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={handleRetry}
                  className="emergency-btn-primary"
                  style={{ flex: 1 }}
                >
                  {viewState.status === 'live' ? 'Refresh Card' : 'Check Live Connection'}
                </button>
              </div>
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
