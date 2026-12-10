'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import OnboardingHeader from '@/components/OnboardingHeader';
import '../../../styles/onboarding.css';

const HYDRATION_GOAL_PRESETS = [1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0] as const;

export default function OnboardingStep2() {
  const router = useRouter();
  const [userRole, setUserRole] = useState<string | null>(null);
  const [hydrationGoal, setHydrationGoal] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null;
    const savedGoal = localStorage.getItem('sc_hydration_goal');
    if (savedGoal !== null) {
      const parsed = parseFloat(savedGoal);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
    return null;
  });
  const [hasExplicitGoalChange, setHasExplicitGoalChange] = useState<boolean>(false);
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

  const handleSelectHydrationGoal = (goal: number) => {
    setHasExplicitGoalChange(true);
    setHydrationGoal(prev => (prev === goal ? null : goal));
  };

  const handleClearHydrationGoal = () => {
    setHasExplicitGoalChange(true);
    setHydrationGoal(null);
  };

  const handleNext = () => {
    if (typeof window !== 'undefined') {
      if (hasExplicitGoalChange) {
        if (hydrationGoal !== null) {
          localStorage.setItem('sc_hydration_goal', hydrationGoal.toString());
        } else {
          localStorage.removeItem('sc_hydration_goal');
        }
      }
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
          <span className="onboarding-badge onboarding-badge--secondary">Education & AI</span>
          <div className="onboarding-steps" role="group" aria-label="Step 2 of 3">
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

        <h1 className="onboarding-title">Educational AI &amp; Wellness</h1>
        <p className="onboarding-subtitle">
          General sickle cell education, your recorded health-log history, and quick access to emergency options.
        </p>

        {/* Educational Highlights — patient-friendly, non-diagnostic copy */}
        <div className="onboarding-pillars" role="group" aria-label="AI and wellness features">
          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--tertiary" aria-hidden="true">💡</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Educational AI Assistant</h2>
              <p className="onboarding-pillar-desc">
                General educational information on hydration, pain topics, and everyday triggers — never medical advice or diagnosis.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon" aria-hidden="true">🔒</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Recorded Health History</h2>
              <p className="onboarding-pillar-desc">
                Review your logged pain, symptoms, and hydration history with your hematologist or care team when discussing your care.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--secondary" aria-hidden="true">🚨</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Access to Emergency Options</h2>
              <p className="onboarding-pillar-desc">
                Open your saved emergency contacts, Medical ID, and manual calling options whenever you choose during urgent moments.
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Routine Preview */}
        <div className="onboarding-interactive-section">
          <span className="onboarding-interactive-label" id="wellness-label">Wellness Preferences</span>

          <div className="onboarding-field" style={{ marginBottom: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="onboarding-label" id="hydration-goal-label" aria-live="polite">
                Personal Hydration Goal (optional):{' '}
                <strong>{hydrationGoal !== null ? `${hydrationGoal.toFixed(1)} L/day` : 'Not set'}</strong>
              </span>
              {hydrationGoal !== null && (
                <button
                  type="button"
                  onClick={handleClearHydrationGoal}
                  className="onboarding-header-skip-btn"
                  aria-label="Clear selected hydration goal"
                >
                  Clear goal
                </button>
              )}
            </div>
            <p className="onboarding-field-hint" style={{ margin: '2px 0 6px' }}>
              Hydration needs are individual. Follow the fluid guidance recommended by your healthcare team, or leave this unset.
            </p>
            <div
              className="onboarding-pills"
              role="group"
              aria-labelledby="hydration-goal-label"
            >
              {HYDRATION_GOAL_PRESETS.map(val => {
                const isSelected = hydrationGoal === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => handleSelectHydrationGoal(val)}
                    className={`onboarding-pill-btn ${isSelected ? 'onboarding-pill-btn--active' : ''}`}
                    aria-pressed={isSelected}
                    aria-label={`${isSelected ? 'Deselect' : 'Select'} ${val.toFixed(1)} litres per day hydration goal`}
                  >
                    {val.toFixed(1)} L
                  </button>
                );
              })}
            </div>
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
    </main>
  );
}
