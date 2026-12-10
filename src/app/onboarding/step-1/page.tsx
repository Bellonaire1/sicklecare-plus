'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import OnboardingHeader from '@/components/OnboardingHeader';
import '../../../styles/onboarding.css';

const FOCUS_OPTIONS = [
  { id: 'crisis', label: '🛡️ Pain & Symptom Logs' },
  { id: 'hydration', label: '💧 Hydration & Pain' },
  { id: 'sos', label: '⚡ Emergency ID' },
  { id: 'caregiver', label: '🤝 Caregiver Sync' },
];

export default function OnboardingStep1() {
  const router = useRouter();
  const [userRole, setUserRole] = useState<string | null>(null);
  const [selectedFocus, setSelectedFocus] = useState<string[]>(['crisis', 'sos']);

  useEffect(() => {
    fetch('/api/auth/me')
      .then(res => {
        if (!res.ok) throw new Error('Not authenticated');
        return res.json();
      })
      .then(data => {
        setUserRole(data.role);
      })
      .catch(() => router.push('/auth?mode=login'));
  }, [router]);

  const toggleFocus = (id: string) => {
    setSelectedFocus(prev =>
      prev.includes(id) ? prev.filter(f => f !== id) : [...prev, id]
    );
  };

  const handleNext = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('sc_onboarding_focus', JSON.stringify(selectedFocus));
    }
    router.push('/onboarding/step-2');
  };

  const handleSkip = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('sc_show_celebration', 'true');
    }
    router.push('/dashboard');
  };

  /* Show a branded loading skeleton while the auth check is in flight */
  if (!userRole) {
    return (
      <main className="onboarding-page" aria-busy="true" aria-label="Loading, please wait">
        <OnboardingHeader />
        <div className="onboarding-card" style={{ minHeight: '420px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <p className="onboarding-subtitle" style={{ opacity: 0.5 }}>Loading your profile…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="onboarding-page">
      <OnboardingHeader />
      
      <div className="onboarding-card">
        {/* Card Top Bar */}
        <div className="onboarding-top-bar">
          <span className="onboarding-badge">Welcome</span>
          <div className="onboarding-steps" role="group" aria-label="Step 1 of 3">
            <span className="onboarding-step-dot onboarding-step-dot--active" aria-current="step" />
            <span className="onboarding-step-dot" />
            <span className="onboarding-step-dot" />
          </div>
          <button
            type="button"
            onClick={handleSkip}
            className="onboarding-header-skip-btn"
            aria-label="Skip onboarding and go directly to your dashboard"
          >
            Skip &rarr;
          </button>
        </div>

        {/* Step counter for screen readers and visual consistency */}
        <p className="onboarding-step-text" aria-live="polite">Step 1 of 3</p>

        <h1 className="onboarding-title">Daily Care, Simplified</h1>
        <p className="onboarding-subtitle">
          Log pain and symptoms, track daily hydration, review personal patterns, and access emergency information in one place.
        </p>

        {/* Feature Overview Pillars */}
        <div className="onboarding-pillars" role="group" aria-label="Key features">
          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon" aria-hidden="true">🛡️</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Pain &amp; Symptom Logging</h2>
              <p className="onboarding-pillar-desc">
                Record pain, symptoms, and daily hydration in seconds, and review your logged patterns over time.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--secondary" aria-hidden="true">⚡</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Offline Emergency ID</h2>
              <p className="onboarding-pillar-desc">
                 Access medical information and contacts from this device when offline setup has been completed.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--tertiary" aria-hidden="true">🤝</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Connected Care</h2>
              <p className="onboarding-pillar-desc">
                 Share information with family, caregivers, and doctors when the required links and connection are available.
              </p>
            </div>
          </div>
        </div>

        {/* Focus Selection */}
        <div className="onboarding-interactive-section">
          <span className="onboarding-interactive-label" id="focus-label">Select your primary goals:</span>
          <div
            className="onboarding-pills"
            role="group"
            aria-labelledby="focus-label"
          >
            {FOCUS_OPTIONS.map(opt => {
              const isSelected = selectedFocus.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleFocus(opt.id)}
                  className={`onboarding-pill-btn ${isSelected ? 'onboarding-pill-btn--active' : ''}`}
                  aria-pressed={isSelected}
                  aria-label={`${isSelected ? 'Deselect' : 'Select'} ${opt.label.replace(/^[^\s]+\s/, '')} as a goal`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <div className="onboarding-actions">
          <button
            type="button"
            onClick={handleNext}
            className="onboarding-btn onboarding-btn--primary"
            aria-label="Save goals and continue to step 2 of 3"
          >
            Continue to Step 2 &rarr;
          </button>
        </div>
        
        <button
          type="button"
          onClick={handleSkip}
          className="onboarding-skip-link"
          aria-label="Skip all onboarding steps and go directly to your dashboard"
        >
          Skip onboarding &amp; go to Dashboard
        </button>
      </div>
    </main>
  );
}
