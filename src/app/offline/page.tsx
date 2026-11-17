'use client';

import './offline.css';

export default function OfflinePage(): React.JSX.Element {
  const handleRetry = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const handleGoBack = () => {
    if (typeof window !== 'undefined') {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.reload();
      }
    }
  };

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
            Sickle Care+ detected no internet connection. To protect your data and privacy, new screens cannot be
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

          {/* Actions */}
          <div className="offline-actions">
            <button
              type="button"
              onClick={handleRetry}
              className="offline-btn-primary"
              data-testid="retry-btn"
              aria-label="Retry network connection"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={handleGoBack}
              className="offline-btn-outline"
              data-testid="back-btn"
              aria-label="Return to previous screen"
            >
              Return to Previous Screen
            </button>
          </div>

          <p className="offline-disclaimer" data-testid="offline-disclaimer">
            Notice: Emergency Medical ID is not accessible from a locked phone. Sickle Care+ does not provide automatic
            emergency dispatch or ambulance services.
          </p>
        </article>
      </main>
    </div>
  );
}
