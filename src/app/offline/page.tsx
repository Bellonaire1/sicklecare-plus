'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import './offline.css';

export default function OfflinePage(): React.JSX.Element {
  const [isChecking, setIsChecking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusType, setStatusType] = useState<'info' | 'error'>('info');
  const isCheckingRef = useRef(false);

  const getTargetRoute = useCallback((): string => {
    if (typeof window === 'undefined') return '/';
    const path = window.location.pathname || '/';
    if (path === '/offline' || path === '/offline/') {
      return '/';
    }
    return window.location.pathname + window.location.search;
  }, []);

  const verifyAndRecover = useCallback(
    async (isManual: boolean) => {
      if (typeof window === 'undefined') return;
      if (isCheckingRef.current) return;
      isCheckingRef.current = true;
      setIsChecking(true);

      if (isManual) {
        setStatusType('info');
        setStatusMessage('Verifying network connection...');
      }

      const target = getTargetRoute();

      // Quick check: if device explicitly reports offline, stop immediately
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setTimeout(() => {
          isCheckingRef.current = false;
          setIsChecking(false);
          if (isManual) {
            setStatusType('error');
            setStatusMessage('Device is still offline. Please check your internet connection.');
          }
        }, 500);
        return;
      }

      try {
        // Active network probe: HEAD request bypasses SW GET listener and reaches the network directly.
        // redirect: 'manual' ensures auth redirects (e.g. 307 to Vercel SSO login) resolve as opaqueredirect
        // instead of triggering a cross-origin CORS fetch rejection that would misclassify the user as offline.
        await fetch(`/?probe=${Date.now()}`, { method: 'HEAD', cache: 'no-store', redirect: 'manual' });
        setStatusType('info');
        setStatusMessage('Connection restored! Returning to app...');
        window.location.replace(target);
      } catch {
        isCheckingRef.current = false;
        setIsChecking(false);
        if (isManual) {
          setStatusType('error');
          setStatusMessage('Unable to reach the server. Please check your connection and try again.');
        } else {
          setStatusMessage(null);
        }
      }
    },
    [getTargetRoute]
  );

  const handleRetry = () => {
    verifyAndRecover(true);
  };

  const handleGoBack = () => {
    if (typeof window !== 'undefined') {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        verifyAndRecover(true);
      }
    }
  };

  // Automatic recovery when browser transitions back online
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let timeoutId: NodeJS.Timeout | undefined;
    const handleOnline = () => {
      // Allow network interface to settle after reconnection before active probe
      timeoutId = setTimeout(() => {
        verifyAndRecover(false);
      }, 1000);
    };

    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [verifyAndRecover]);

  return (
    <div className="offline-page">
      <main className="offline-container" aria-label="Offline Mode">
        <article className="offline-card" data-testid="offline-shell-card">
          <div className="offline-icon" aria-hidden="true">
            📵
          </div>

          <h1 className="offline-title" data-testid="offline-title">
            You&apos;re Currently Offline
          </h1>

          <p className="offline-desc" data-testid="offline-desc">
             SickleCare+ detected no internet connection. To protect your data and privacy, new screens cannot be
            opened until your connection is restored.
          </p>

          {/* Feature Availability Grid */}
          <section className="offline-features-list" aria-label="Offline Feature Availability">
            <div className="offline-feature-item" data-testid="feature-logging">
              <span className="offline-feature-icon" aria-hidden="true">
                📝
              </span>
              <div className="offline-feature-content">
                <span className="offline-feature-title">Health Logging (Open Tabs Only)</span>
                <span className="offline-feature-text">
                  If you already have your Dashboard or Log screen open in an active tab, you can continue recording
                  entries offline to your local queue. New screens cannot be opened while disconnected.
                </span>
              </div>
            </div>

            <div className="offline-feature-item" data-testid="feature-medical-id">
              <span className="offline-feature-icon" aria-hidden="true">
                🔒
              </span>
              <div className="offline-feature-content">
                <span className="offline-feature-title">Emergency Medical ID (Identity-Locked)</span>
                <span className="offline-feature-text">
                  To protect sensitive medical records, your Emergency Medical ID remains locked on cold offline start.
                  It is only visible if your identity was already verified in this session before losing connectivity.
                </span>
              </div>
            </div>

            <div className="offline-feature-item" data-testid="feature-online-only">
              <span className="offline-feature-icon" aria-hidden="true">
                🌐
              </span>
              <div className="offline-feature-content">
                <span className="offline-feature-title">Cloud Features (Online Only)</span>
                <span className="offline-feature-text">
                  AI education, doctor reports, care team sync, and emergency caregiver notifications require an active
                  connection.
                </span>
              </div>
            </div>
          </section>

          {statusMessage && (
            <div
              className={`offline-status-container offline-status-${statusType}`}
              data-testid="offline-status-message"
              role="status"
              aria-live="polite"
            >
              {statusMessage}
            </div>
          )}

          {/* Actions */}
          <div className="offline-actions">
            <button
              type="button"
              onClick={handleRetry}
              disabled={isChecking}
              className="offline-btn-primary"
              data-testid="retry-btn"
              aria-label="Retry network connection"
            >
              {isChecking ? 'Checking connection...' : 'Retry Connection'}
            </button>
            <button
              type="button"
              onClick={handleGoBack}
              disabled={isChecking}
              className="offline-btn-outline"
              data-testid="back-btn"
              aria-label="Return to previous screen"
            >
              Return to Previous Screen
            </button>
          </div>

          <p className="offline-disclaimer" data-testid="offline-disclaimer">
             Notice: Emergency Medical ID is not accessible from a locked phone. SickleCare+ does not provide automatic
             emergency dispatch or ambulance services.
          </p>
        </article>
      </main>
    </div>
  );
}
