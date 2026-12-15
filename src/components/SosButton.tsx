'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { getLocalMedicalId } from '@/lib/offline/medicalId';
import { getActiveUserId } from '@/lib/offline/healthLogs';

export const SOS_CONTACTS_TIMEOUT_MS = 5000;

export interface EmergencyContactItem {
  id?: string;
  name: string;
  phone: string;
  relation: string;
}

export interface SosButtonProps {
  verifiedUserId?: string;
}

export function cleanTelUri(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.getAttribute('aria-hidden') !== 'true' && !el.hasAttribute('disabled'),
  );
}

function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = SOS_CONTACTS_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      reject(new DOMException('Emergency contacts request timed out.', 'AbortError'));
    }, timeoutMs);
  });

  return Promise.race([fetch(input, { ...init, signal: controller.signal }), timeoutPromise]).finally(() => {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  });
}

export default function SosButton({ verifiedUserId }: SosButtonProps): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [contacts, setContacts] = useState<EmergencyContactItem[]>([]);
  const [authError, setAuthError] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [contactFetchError, setContactFetchError] = useState(false);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [ownershipUnverified, setOwnershipUnverified] = useState(false);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstActionRef = useRef<HTMLAnchorElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const loadGenerationRef = useRef(0);
  const authRejectedRef = useRef(false);
  const isClosingRef = useRef(false);

  const loadOfflineContacts = useCallback(async (generation: number): Promise<void> => {
    if (authRejectedRef.current) {
      if (loadGenerationRef.current === generation) {
        setContacts([]);
        setAuthError(true);
      }
      return;
    }

    const activeUserId = getActiveUserId()?.trim() || null;
    const expectedUserId = verifiedUserId?.trim() || null;

    // Require consistent, verified owner identity before reading cached contacts.
    const resolvedOwnerId =
      expectedUserId && activeUserId
        ? expectedUserId === activeUserId
          ? expectedUserId
          : null
        : expectedUserId || activeUserId;

    if (!resolvedOwnerId) {
      if (loadGenerationRef.current === generation) {
        setOwnershipUnverified(true);
        setContacts([]);
      }
      return;
    }

    try {
      const cached = await getLocalMedicalId(resolvedOwnerId);
      if (loadGenerationRef.current !== generation) return;
      if (cached && cached.warriorId === resolvedOwnerId && Array.isArray(cached.emergencyContacts)) {
        setContacts(cached.emergencyContacts);
        return;
      }
      setContacts([]);
    } catch {
      if (loadGenerationRef.current === generation) {
        setContacts([]);
      }
    }
  }, [verifiedUserId]);

  const loadContacts = useCallback(async (): Promise<void> => {
    const generation = ++loadGenerationRef.current;
    setIsLoading(true);
    setContacts([]);
    setAuthError(false);
    setIsOffline(false);
    setContactFetchError(false);
    setContactsLoaded(false);
    setOwnershipUnverified(false);

    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;

    if (!online) {
      setIsOffline(true);
      await loadOfflineContacts(generation);
      if (loadGenerationRef.current === generation) {
        setIsLoading(false);
      }
      return;
    }

    try {
      const res = await fetchWithTimeout('/api/emergency-contacts', {}, SOS_CONTACTS_TIMEOUT_MS);
      if (loadGenerationRef.current !== generation) return;

      if (res.status === 401 || res.status === 403) {
        // Explicit access denial must never fall back to private cached contacts.
        authRejectedRef.current = true;
        setContacts([]);
        setAuthError(true);
        setIsLoading(false);
        return;
      }

      if (res.ok) {
        const data: unknown = await res.json();
        if (loadGenerationRef.current !== generation) return;
        if (Array.isArray(data)) {
          authRejectedRef.current = false;
          setContacts(data as EmergencyContactItem[]);
          setContactsLoaded(true);
        } else {
          setContactFetchError(true);
          await loadOfflineContacts(generation);
        }
        if (loadGenerationRef.current === generation) {
          setIsLoading(false);
        }
        return;
      }

      setContactFetchError(true);
      setIsOffline(true);
      await loadOfflineContacts(generation);
    } catch {
      if (loadGenerationRef.current !== generation) return;
      setContactFetchError(true);
      setIsOffline(true);
      await loadOfflineContacts(generation);
    } finally {
      if (loadGenerationRef.current === generation) {
        setIsLoading(false);
      }
    }
  }, [loadOfflineContacts]);

  const openDialog = useCallback((): void => {
    isClosingRef.current = false;
    if (typeof document !== 'undefined') {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    setIsOpen(true);
    void loadContacts();
  }, [loadContacts]);

  const closeDialog = useCallback((): void => {
    isClosingRef.current = true;
    loadGenerationRef.current += 1;
    setIsOpen(false);
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev && typeof document !== 'undefined' && document.contains(prev) && prev !== document.body) {
      prev.focus();
    } else {
      triggerRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    const handleOpenSos = (): void => {
      openDialog();
    };
    window.addEventListener('sicklecare:open-sos', handleOpenSos);
    return () => window.removeEventListener('sicklecare:open-sos', handleOpenSos);
  }, [openDialog]);

  useEffect(() => {
    if (!isOpen) return;
    firstActionRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDialog();
        return;
      }

      if (e.key === 'Tab') {
        const modal = modalRef.current;
        if (!modal) return;
        const focusables = getFocusableElements(modal);
        if (focusables.length === 0) {
          e.preventDefault();
          modal.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (!modal.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }

        if (e.shiftKey) {
          if (active === first || active === modal) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const handleFocusIn = (e: FocusEvent): void => {
      if (isClosingRef.current) return;
      const modal = modalRef.current;
      if (!modal) return;
      if (e.target instanceof Node && !modal.contains(e.target)) {
        const focusables = getFocusableElements(modal);
        (firstActionRef.current ?? focusables[0] ?? modal).focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, [closeDialog, isOpen]);

  return (
    <>
      <button
        type="button"
        className="sos-button"
        ref={triggerRef}
        aria-label="Open Emergency Assistance Options"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={openDialog}
      >
        <span className="sos-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3.5 3.5 7v5.8c0 4.1 3.1 7.2 8.5 8.7 5.4-1.5 8.5-4.6 8.5-8.7V7L12 3.5Z"/><path d="M12 8v5.5M12 17h.01"/></svg></span>
        <span aria-hidden="true">SOS</span>
      </button>

      {isOpen && (
        <div
          className="sos-modal-overlay"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDialog();
          }}
        >
          <div
            ref={modalRef}
            tabIndex={-1}
            className="sos-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sos-dialog-title"
          >
            <div className="sos-modal-header">
              <div className="sos-modal-title-row">
                <span className="sos-modal-icon" aria-hidden="true">!</span>
                <h2 id="sos-dialog-title" className="sos-modal-title">Emergency Assistance</h2>
              </div>
              <button
                type="button"
                className="sos-modal-close-btn"
                aria-label="Close emergency options"
                onClick={closeDialog}
              >
                ✕
              </button>
            </div>

            <div className="sos-alert-banner" role="alert">
              <p className="sos-alert-headline">No automated alert was sent.</p>
              <p className="sos-alert-body">
                SickleCare+ does not automatically dial numbers or dispatch emergency services.
                If you are in immediate life-threatening danger, proceed to the nearest hospital
                or contact local emergency services immediately.
              </p>
            </div>

            <div className="sos-nigeria-section">
              <h3 className="sos-section-title">Nigeria emergency services</h3>
              <a
                ref={firstActionRef}
                className="sos-nigeria-call"
                href="tel:112"
                aria-label="Call Nigeria emergency services at 112"
              >
                Call 112
              </a>
              <p className="sos-nigeria-hint">Tap to place a call. SickleCare+ will not call automatically.</p>
            </div>

            <div className="sos-contacts-section">
              <h3 className="sos-section-title">Saved Emergency Contacts</h3>
              {isLoading ? (
                <p className="sos-loading-text">Loading emergency contacts...</p>
              ) : authError ? (
                <div className="sos-notice-box" role="alert">
                  <p>Your session has expired. Sign in to view your online contacts.</p>
                  <Link href="/auth?mode=login" className="sos-action-link" onClick={closeDialog}>
                    Sign In
                  </Link>
                </div>
              ) : contacts.length > 0 ? (
                <div className="sos-contacts-list">
                  {isOffline && (
                    <p className="sos-offline-note">
                      {contactFetchError
                        ? 'Contacts could not be fetched. Showing contacts cached on this device.'
                        : 'Offline mode: showing contacts cached on this device.'}
                    </p>
                  )}
                  {contacts.map((c, idx) => (
                    <div key={c.id || `contact-${idx}`} className="sos-contact-card">
                      <div className="sos-contact-info">
                        <span className="sos-contact-name">{c.name}</span>
                        <span className="sos-contact-relation">({c.relation})</span>
                        <span className="sos-contact-phone">{c.phone}</span>
                      </div>
                      <a
                        href={`tel:${cleanTelUri(c.phone)}`}
                        className="sos-call-btn"
                        aria-label={`Call ${c.name}`}
                      >
                        Call
                      </a>
                    </div>
                  ))}
                </div>
              ) : contactFetchError ? (
                <div className="sos-notice-box" role="alert">
                  <p>Could not load your saved emergency contacts right now.</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="sos-action-link"
                      onClick={() => void loadContacts()}
                    >
                      Retry loading contacts
                    </button>
                    <Link
                      href="/emergency/medical-id"
                      className="sos-action-link"
                      onClick={closeDialog}
                    >
                      Open Emergency Medical ID
                    </Link>
                  </div>
                </div>
              ) : isOffline && ownershipUnverified ? (
                <div className="sos-notice-box" role="alert">
                  <p>Offline emergency contacts are unavailable until your identity is verified while online.</p>
                  <Link
                    href="/emergency/medical-id"
                    className="sos-action-link"
                    onClick={closeDialog}
                  >
                    Open Emergency Medical ID
                  </Link>
                </div>
              ) : isOffline ? (
                <div className="sos-notice-box">
                  <p>You are offline and no cached emergency contacts are available on this device.</p>
                  <Link
                    href="/emergency/medical-id"
                    className="sos-action-link"
                    onClick={closeDialog}
                  >
                    Open Emergency Medical ID
                  </Link>
                </div>
              ) : contactsLoaded ? (
                <div className="sos-notice-box">
                  <p>No emergency contacts have been added yet.</p>
                  <Link
                    href="/dashboard/profile"
                    className="sos-action-link"
                    onClick={closeDialog}
                  >
                    Manage contacts in Profile
                  </Link>
                </div>
              ) : (
                <div className="sos-notice-box">
                  <p>Could not load your saved emergency contacts right now.</p>
                </div>
              )}
            </div>

            <div className="sos-medid-section">
              <Link
                href="/emergency/medical-id"
                className="sos-medid-btn"
                onClick={closeDialog}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h4m-2-2v4m5-2h3m-3 4h3M7 15h4"/></svg> View Medical ID
              </Link>
              <p className="sos-medid-hint">
                Offline access depends on enabling offline opt-in, saving your Emergency Medical ID on this device, and verifying your identity while online.
              </p>
            </div>

            <div className="sos-modal-footer">
              <button
                type="button"
                className="sos-close-btn"
                onClick={closeDialog}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
