'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import OnboardingHeader from '@/components/OnboardingHeader';
import '../../../styles/onboarding.css';

export default function OnboardingStep2() {
  const router = useRouter();
  const [userRole, setUserRole] = useState<string | null>(null);
  const [hydrationGoal, setHydrationGoal] = useState<number>(3.0);
  const [enableReminders, setEnableReminders] = useState<boolean>(true);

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

  const handleNext = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('sc_hydration_goal', hydrationGoal.toString());
      localStorage.setItem('sc_enable_reminders', enableReminders ? 'true' : 'false');
    }
    router.push('/onboarding/step-3');
  };

  const handleBack = () => {
    router.push('/onboarding/step-1');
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
      <div className="onboarding-page" aria-busy="true" aria-label="Loading, please wait">
        <OnboardingHeader />
        <div className="onboarding-card" style={{ minHeight: '420px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <p className="onboarding-subtitle" style={{ opacity: 0.5 }}>Loading your profile…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="onboarding-page">
      <OnboardingHeader />

      <div className="onboarding-card">
        {/* Card Top Bar */}
        <div className="onboarding-top-bar">
          <span className="onboarding-badge onboarding-badge--secondary">Education & AI</span>
          <div className="onboarding-steps" aria-label="Step 2 of 3">
            <span className="onboarding-step-dot onboarding-step-dot--complete" />
            <span className="onboarding-step-dot onboarding-step-dot--active" aria-current="step" />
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
        <p className="onboarding-step-text" aria-live="polite">Step 2 of 3</p>

        <h1 className="onboarding-title">Smart AI & Wellness</h1>
        <p className="onboarding-subtitle">
          Evidence-based health guidance backed by clinical safety guardrails.
        </p>

        {/* Short, Punchy Educational Highlights — using patient-friendly language */}
        <div className="onboarding-pillars" aria-label="AI and wellness features">
          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--tertiary" aria-hidden="true">💡</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">AI Health Assistant</h2>
              <p className="onboarding-pillar-desc">
                Instant educational answers on pain, hydration, and weather triggers.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon" aria-hidden="true">🔒</div>
            <div className="onboarding-pillar-content">
              {/* Was "Immutable Event Logs" — replaced with patient-friendly language (H2 fix) */}
              <h2 className="onboarding-pillar-title">Permanent Health Records</h2>
              <p className="onboarding-pillar-desc">
                Your entries are retained as a record for review with your hematologist; keep them accurate and discuss medical decisions with your care team.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--secondary" aria-hidden="true">🚨</div>
            <div className="onboarding-pillar-content">
              {/* Was "3-Branch Safety Escalation" — replaced with patient-friendly language (H2 fix) */}
              <h2 className="onboarding-pillar-title">Smart Distress Detection</h2>
              <p className="onboarding-pillar-desc">
                Detects distress language and surfaces an immediate SOS alert when you need help.
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Routine Preview */}
        <div className="onboarding-interactive-section">
          <span className="onboarding-interactive-label" id="wellness-label">Wellness Goal Preview</span>
          
          <div className="onboarding-field" style={{ marginBottom: '12px' }}>
            <label className="onboarding-label" htmlFor="hydration-goal">
              Hydration Goal: <strong>{hydrationGoal.toFixed(1)} L/day</strong>
            </label>
            <input
              id="hydration-goal"
              type="range"
              min="1.5"
              max="5.0"
              step="0.5"
              value={hydrationGoal}
              onChange={(e) => setHydrationGoal(parseFloat(e.target.value))}
              aria-label={`Daily hydration goal: ${hydrationGoal.toFixed(1)} litres per day`}
              aria-valuemin={1.5}
              aria-valuemax={5.0}
              aria-valuenow={hydrationGoal}
              aria-valuetext={`${hydrationGoal.toFixed(1)} litres per day`}
              style={{ width: '100%', cursor: 'pointer', accentColor: 'var(--color-roles-primary)' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <input
              id="reminders-toggle"
              type="checkbox"
              checked={enableReminders}
              onChange={(e) => setEnableReminders(e.target.checked)}
              aria-label="Enable daily wellness reminders"
              style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--color-roles-primary)' }}
            />
            <label htmlFor="reminders-toggle" className="onboarding-label" style={{ cursor: 'pointer', margin: 0 }}>
              Enable daily reminders
            </label>
          </div>
        </div>

        {/* Actions */}
        <div className="onboarding-actions">
          <button
            type="button"
            onClick={handleNext}
            className="onboarding-btn onboarding-btn--primary"
            aria-label="Save wellness settings and continue to step 3 of 3"
          >
            Continue to Step 3 &rarr;
          </button>
          <button
            type="button"
            onClick={handleBack}
            className="onboarding-btn onboarding-btn--secondary"
            aria-label="Go back to step 1 of 3"
          >
            &larr; Back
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
    </div>
  );
}
