'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { getLocalMedicalId } from '@/lib/offline/medicalId';
import { getActiveUserId } from '@/lib/offline/healthLogs';

export interface EmergencyContactItem {
  id?: string;
  name: string;
  phone: string;
  relation: string;
}

export function cleanTelUri(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

export default function SosButton(): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [contacts, setContacts] = useState<EmergencyContactItem[]>([]);
  const [authError, setAuthError] = useState(false);
  const [isOffline, setIsOffline] = useState(false);

  const loadOfflineContacts = useCallback(async (): Promise<void> => {
    try {
      const activeUserId = getActiveUserId();
      if (activeUserId) {
        const cached = await getLocalMedicalId(activeUserId);
        if (cached && Array.isArray(cached.emergencyContacts)) {
          setContacts(cached.emergencyContacts);
          return;
        }
      }
      setContacts([]);
    } catch {
      setContacts([]);
    }
  }, []);

  const loadContacts = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setAuthError(false);
    setIsOffline(false);

    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;

    if (!online) {
      setIsOffline(true);
      await loadOfflineContacts();
      setIsLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/emergency-contacts');
      if (res.status === 401) {
        setAuthError(true);
        setIsLoading(false);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setContacts(data);
        } else {
          setContacts([]);
        }
        setIsLoading(false);
        return;
      }
      setIsOffline(true);
      await loadOfflineContacts();
    } catch {
      setIsOffline(true);
      await loadOfflineContacts();
    } finally {
      setIsLoading(false);
    }
  }, [loadOfflineContacts]);

  const openDialog = useCallback((): void => {
    setIsOpen(true);
    void loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    const handleOpenSos = (): void => {
      openDialog();
    };
    window.addEventListener('sicklecare:open-sos', handleOpenSos);
    return () => window.removeEventListener('sicklecare:open-sos', handleOpenSos);
  }, [openDialog]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  return (
    <>
      <button
        type="button"
        className="sos-button"
        aria-label="Open Emergency Assistance Options"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={openDialog}
      >
        <span className="sos-icon" aria-hidden="true">⚠️</span>
        <span aria-hidden="true">SOS</span>
      </button>

      {isOpen && (
        <div
          className="sos-modal-overlay"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
        >
          <div
            className="sos-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sos-dialog-title"
          >
            <div className="sos-modal-header">
              <div className="sos-modal-title-row">
                <span className="sos-modal-icon" aria-hidden="true">🚨</span>
                <h2 id="sos-dialog-title" className="sos-modal-title">Emergency Assistance</h2>
              </div>
              <button
                type="button"
                className="sos-modal-close-btn"
                aria-label="Close emergency options"
                onClick={() => setIsOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="sos-alert-banner" role="alert">
              <p className="sos-alert-headline">⚠️ No automated alert was sent.</p>
              <p className="sos-alert-body">
                Sickle Care+ does not automatically dial numbers or dispatch emergency services.
                If you are in immediate life-threatening danger, proceed to the nearest hospital
                or contact local emergency services immediately.
              </p>
            </div>

            <div className="sos-contacts-section">
              <h3 className="sos-section-title">Saved Emergency Contacts</h3>
              {isLoading ? (
                <p className="sos-loading-text">Loading emergency contacts...</p>
              ) : authError ? (
                <div className="sos-notice-box">
                  <p>Your session has expired. Sign in to view your online contacts.</p>
                  <Link href="/auth?mode=login" className="sos-action-link" onClick={() => setIsOpen(false)}>
                    Sign In
                  </Link>
                </div>
              ) : contacts.length > 0 ? (
                <div className="sos-contacts-list">
                  {isOffline && (
                    <p className="sos-offline-note">Offline mode: showing contacts cached on this device.</p>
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
                        📞 Call
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="sos-notice-box">
                  <p>No emergency contacts have been added yet.</p>
                  <Link
                    href="/emergency/medical-id"
                    className="sos-action-link"
                    onClick={() => setIsOpen(false)}
                  >
                    Add Contacts in Emergency Medical ID
                  </Link>
                </div>
              )}
            </div>

            <div className="sos-nigeria-section">
              <h3 className="sos-section-title">Nigeria emergency services</h3>
              <a className="sos-nigeria-call" href="tel:112" aria-label="Call Nigeria emergency services at 112">
                Call 112
              </a>
              <p className="sos-nigeria-hint">Tap to place a call. Sickle Care+ will not call automatically.</p>
            </div>

            <div className="sos-medid-section">
              <Link
                href="/emergency/medical-id"
                className="sos-medid-btn"
                onClick={() => setIsOpen(false)}
              >
                📄 View Offline Emergency Medical ID
              </Link>
              <p className="sos-medid-hint">
                Offline access depends on enabling offline opt-in, saving your Emergency Medical ID on this device, and verifying your identity while online.
              </p>
            </div>

            <div className="sos-modal-footer">
              <button
                type="button"
                className="sos-close-btn"
                onClick={() => setIsOpen(false)}
              >
                Dismiss / Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
