'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import OnboardingHeader from '@/components/OnboardingHeader';
import ButtonSpinner from '@/components/ButtonSpinner';
import '../../../styles/onboarding.css';

const PHONE_REGEX = /^\+?[\d\s\-().]{7,20}$/;

export default function OnboardingStep3() {
  const router = useRouter();
  const [userRole, setUserRole] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [emergencyPhoneError, setEmergencyPhoneError] = useState('');
  const [apiError, setApiError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => {
        if (!res.ok) throw new Error('Not authenticated');
        return res.json();
      })
      .then((data) => {
        setUserRole(data.role);
      })
      .catch(() => router.push('/auth?mode=login'));
  }, [router]);

  /** Client-side validation before submitting optional emergency phone */
  const validate = (): boolean => {
    const phone = emergencyPhone.trim();
    if (phone && !PHONE_REGEX.test(phone)) {
      setEmergencyPhoneError('Enter a valid phone number (e.g. +234 801 234 5678)');
      return false;
    }
    setEmergencyPhoneError('');
    return true;
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!validate()) return;

    const phone = emergencyPhone.trim();

    // If no emergency phone was provided, skip API call and proceed to dashboard
    if (!phone) {
      if (typeof window !== 'undefined') {
        localStorage.setItem('sc_show_celebration', 'true');
      }
      router.push('/dashboard');
      return;
    }

    setIsSubmitting(true);
    setApiError('');
    setSessionExpired(false);

    try {
      const res = await fetch('/api/emergency-contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Primary Emergency Contact',
          phone,
          relation: 'Emergency Contact',
        }),
      });

      if (!res.ok) {
        if (res.status === 401) {
          setSessionExpired(true);
          setApiError('Your session has expired. Please sign in again to continue.');
        } else if (res.status === 400) {
          setApiError('Please enter a valid emergency contact phone number.');
        } else if (res.status >= 500) {
          setApiError('Unable to save emergency contact due to a server error. Please try again, or skip for now.');
        } else {
          setApiError('Could not save emergency contact. Please try again, or skip for now.');
        }
        return;
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('sc_show_celebration', 'true');
      }
      router.push('/dashboard');
    } catch {
      setApiError('Network connection error. Please check your internet connection and try again, or skip for now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkip = () => {
    if (isSubmitting) return;
    if (typeof window !== 'undefined') {
      localStorage.setItem('sc_show_celebration', 'true');
    }
    router.push('/dashboard');
  };

  const handleBack = () => {
    router.push('/onboarding/step-2');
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
          <span className="onboarding-badge onboarding-badge--accent">Emergency Contact</span>
          <div className="onboarding-steps" role="group" aria-label="Step 3 of 3">
            <span className="onboarding-step-dot onboarding-step-dot--complete" />
            <span className="onboarding-step-dot onboarding-step-dot--complete" />
            <span className="onboarding-step-dot onboarding-step-dot--active" aria-current="step" />
          </div>
          <span className="onboarding-step-counter" aria-live="polite">Step 3 of 3</span>
        </div>

        <h1 className="onboarding-title">Emergency Contact Setup</h1>
        <p className="onboarding-subtitle">
          Save a trusted phone number to your profile so it&apos;s readily accessible in an emergency.
        </p>

        {/* Actionable Error Notice if saving failed */}
        {apiError && (
          <div
            className="onboarding-api-notice"
            role="alert"
            aria-live="assertive"
            style={{
              borderColor: 'var(--color-roles-error)',
              backgroundColor: 'var(--color-roles-error-container, #FFEDEA)',
              color: 'var(--color-roles-on-error-container, #410002)',
              marginBottom: '16px',
            }}
          >
            <div>{apiError}</div>
            {sessionExpired && (
              <div style={{ marginTop: '8px' }}>
                <a
                  href="/auth?mode=login"
                  style={{
                    color: 'var(--color-roles-error, #BA1A1A)',
                    fontWeight: 600,
                    textDecoration: 'underline',
                  }}
                >
                  Go to Sign In &rarr;
                </a>
              </div>
            )}
          </div>
        )}

        {/* Accurate, Modest Future-Feature Note */}
        <div
          className="onboarding-future-note"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: '8px',
            backgroundColor: 'var(--color-roles-surface-variant, #EEF0F8)',
            color: 'var(--color-roles-on-surface-variant, #44474E)',
            fontSize: '0.85rem',
            lineHeight: '1.4',
            marginBottom: '16px',
            border: '1px solid var(--color-roles-outline-variant, #C4C7D0)',
          }}
        >
          <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>ℹ️</span>
          <span>Caregiver linking will be available in a future update.</span>
        </div>

        {/* Feature Highlights */}
        <div className="onboarding-pillars" role="group" aria-label="Key features">
          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--secondary" aria-hidden="true">📞</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Emergency Contact</h2>
              <p className="onboarding-pillar-desc">
                A trusted phone number stored securely on your account profile.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon" aria-hidden="true">📝</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Health Logging</h2>
              <p className="onboarding-pillar-desc">
                Track pain crises, symptoms, and hydration to spot trends over time.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--tertiary" aria-hidden="true">🤖</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">AI Educational Guide</h2>
              <p className="onboarding-pillar-desc">
                Non-diagnostic answers to learn your body and recognize early crisis signs.
              </p>
            </div>
          </div>
        </div>

        {/* Emergency Contact Setup Form */}
        <form onSubmit={handleFinish} className="onboarding-form" aria-label="Emergency contact setup">
          <fieldset className="onboarding-interactive-section" style={{ marginBottom: 0, border: 'none', padding: 0 }}>
            <legend className="onboarding-interactive-label" style={{ padding: 0 }}>
              Primary Emergency Contact (Optional)
            </legend>

            <div className="onboarding-field">
              <label className="onboarding-label" htmlFor="emergency-phone">
                Emergency Phone Number
              </label>
              <input
                id="emergency-phone"
                type="tel"
                className={`onboarding-input${emergencyPhoneError ? ' is-error' : ''}`}
                placeholder="+234 801 234 5678"
                value={emergencyPhone}
                aria-describedby={
                  emergencyPhoneError
                    ? 'emergency-phone-error'
                    : 'emergency-phone-hint'
                }
                aria-invalid={Boolean(emergencyPhoneError)}
                onChange={(e) => {
                  setEmergencyPhone(e.target.value);
                  if (emergencyPhoneError) setEmergencyPhoneError('');
                  if (apiError) setApiError('');
                  if (sessionExpired) setSessionExpired(false);
                }}
              />
              {emergencyPhoneError ? (
                <span
                  id="emergency-phone-error"
                  className="onboarding-field-hint onboarding-field-hint--error"
                  role="alert"
                >
                  {emergencyPhoneError}
                </span>
              ) : (
                <span id="emergency-phone-hint" className="onboarding-field-hint">
                  This phone number will be saved to your profile for emergency reference.
                </span>
              )}
            </div>
          </fieldset>

          {/* Action Buttons */}
          <div className="onboarding-actions">
            <button
              type="submit"
              className="onboarding-btn onboarding-btn--primary"
              disabled={isSubmitting}
              aria-label={
                isSubmitting
                  ? 'Saving emergency contact, please wait'
                  : emergencyPhone.trim()
                  ? 'Save emergency contact and launch dashboard'
                  : 'Finish setup and launch dashboard'
              }
            >
              {isSubmitting && <ButtonSpinner />}
              {isSubmitting
                ? 'Saving Contact…'
                : emergencyPhone.trim()
                ? 'Save & Launch Dashboard 🎉'
                : 'Finish & Launch Dashboard 🎉'}
            </button>

            <div style={{ display: 'flex', gap: '8px', width: '100%' }}>
              <button
                type="button"
                onClick={handleBack}
                className="onboarding-btn onboarding-btn--secondary"
                disabled={isSubmitting}
                aria-label="Go back to step 2"
                style={{ flex: 1 }}
              >
                &larr; Back
              </button>
              <button
                type="button"
                onClick={handleSkip}
                className="onboarding-btn onboarding-btn--secondary"
                disabled={isSubmitting}
                aria-label="Skip emergency contact setup and launch dashboard"
                style={{ flex: 1 }}
              >
                Skip For Now &rarr;
              </button>
            </div>
          </div>
        </form>
      </div>
    </main>
  );
}
