'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import OnboardingHeader from '@/components/OnboardingHeader';
import ButtonSpinner from '@/components/ButtonSpinner';
import '../../../styles/onboarding.css';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function OnboardingStep3() {
  const router = useRouter();
  const [userRole, setUserRole] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [caregiverEmail, setCaregiverEmail] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [caregiverEmailError, setCaregiverEmailError] = useState('');
  const [emergencyPhoneError, setEmergencyPhoneError] = useState('');
  /** Non-blocking notice shown if API calls fail — does not block navigation */
  const [apiNotice, setApiNotice] = useState('');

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

  /** Client-side validation before submitting optional fields */
  const validate = (): boolean => {
    let valid = true;

    if (caregiverEmail.trim() && !EMAIL_REGEX.test(caregiverEmail.trim())) {
      setCaregiverEmailError('Enter a valid email address for the caregiver');
      valid = false;
    } else {
      setCaregiverEmailError('');
    }

    const phone = emergencyPhone.trim();
    if (phone && !/^\+?[\d\s\-().]{7,20}$/.test(phone)) {
      setEmergencyPhoneError('Enter a valid phone number (e.g. +234 801 234 5678)');
      valid = false;
    } else {
      setEmergencyPhoneError('');
    }

    return valid;
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    setApiNotice('');

    let hadError = false;

    try {
      if (caregiverEmail.trim()) {
        const res = await fetch('/api/caregiver-links', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ caregiverEmail: caregiverEmail.trim() }),
        });
        if (!res.ok) hadError = true;
      }

      if (emergencyPhone.trim()) {
        const res = await fetch('/api/emergency-contacts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Primary Emergency Contact',
            phone: emergencyPhone.trim(),
            relation: 'Emergency Contact',
          }),
        });
        if (!res.ok) hadError = true;
      }
    } catch {
      hadError = true;
    } finally {
      setIsSubmitting(false);

      if (typeof window !== 'undefined') {
        localStorage.setItem('sc_show_celebration', 'true');
      }

      if (hadError) {
        /* Non-blocking: inform the user their data was not saved, but still proceed */
        setApiNotice(
          'Some of your care network details could not be saved right now. You can add them later from your dashboard.'
        );
        setTimeout(() => router.push('/dashboard'), 3500);
      } else {
        router.push('/dashboard');
      }
    }
  };

  const handleBack = () => {
    router.push('/onboarding/step-2');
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
          <span className="onboarding-badge onboarding-badge--accent">Ecosystem</span>
          <div className="onboarding-steps" aria-label="Step 3 of 3">
            <span className="onboarding-step-dot onboarding-step-dot--complete" />
            <span className="onboarding-step-dot onboarding-step-dot--complete" />
            <span className="onboarding-step-dot onboarding-step-dot--active" aria-current="step" />
          </div>
          <span className="onboarding-step-counter" aria-live="polite">Step 3 of 3</span>
        </div>

        <h1 className="onboarding-title">Stay Protected & Connected</h1>
        <p className="onboarding-subtitle">
          Link caregivers and emergency contacts for automated SOS notifications.
        </p>

        {/* Non-blocking API error notice */}
        {apiNotice && (
          <div
            className="onboarding-api-notice"
            role="status"
            aria-live="polite"
            aria-label="Notice: some data could not be saved"
          >
            {apiNotice}
          </div>
        )}

        {/* Short, Punchy Sales & Value Highlights */}
        <div className="onboarding-pillars" aria-label="Care network features">
          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--secondary" aria-hidden="true">🚀</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Caregiver & Doctor Sync</h2>
              <p className="onboarding-pillar-desc">
                Automatic emergency alerts sent to loved ones during crisis.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon" aria-hidden="true">📊</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">AI Correlation Trends</h2>
              <p className="onboarding-pillar-desc">
                Discover hidden weather, stress, and hydration trigger patterns.
              </p>
            </div>
          </div>

          <div className="onboarding-pillar-card">
            <div className="onboarding-pillar-icon onboarding-pillar-icon--tertiary" aria-hidden="true">🔒</div>
            <div className="onboarding-pillar-content">
              <h2 className="onboarding-pillar-title">Encrypted Health Vault</h2>
              <p className="onboarding-pillar-desc">
                Field-encrypted storage for lab reports and prescriptions.
              </p>
            </div>
          </div>
        </div>

        {/* Quick Optional Setup Form */}
        <form onSubmit={handleFinish} className="onboarding-form" aria-label="Optional care network setup">
          <fieldset className="onboarding-interactive-section" style={{ marginBottom: 0, border: 'none', padding: 0 }}>
            <legend className="onboarding-interactive-label" style={{ padding: 0 }}>Quick Care Network Setup (Optional)</legend>
            
            <div className="onboarding-field" style={{ marginBottom: '12px' }}>
              <label className="onboarding-label" htmlFor="caregiver-email">
                Caregiver Email
              </label>
              <input
                id="caregiver-email"
                type="email"
                className={`onboarding-input${caregiverEmailError ? ' is-error' : ''}`}
                placeholder="caregiver@example.com"
                value={caregiverEmail}
                aria-describedby={
                  caregiverEmailError
                    ? 'caregiver-email-error'
                    : 'caregiver-email-hint'
                }
                aria-invalid={Boolean(caregiverEmailError)}
                onChange={(e) => {
                  setCaregiverEmail(e.target.value);
                  if (caregiverEmailError) setCaregiverEmailError('');
                }}
              />
              {caregiverEmailError ? (
                <span
                  id="caregiver-email-error"
                  className="onboarding-field-hint onboarding-field-hint--error"
                  role="alert"
                >
                  {caregiverEmailError}
                </span>
              ) : (
                <span id="caregiver-email-hint" className="onboarding-field-hint">
                  They will receive an invite to view your health updates
                </span>
              )}
            </div>

            <div className="onboarding-field">
              <label className="onboarding-label" htmlFor="emergency-phone">
                Emergency Phone Number
              </label>
              <input
                id="emergency-phone"
                type="tel"
                className={`onboarding-input${emergencyPhoneError ? ' is-error' : ''}`}
                placeholder="+1 555 000 0000"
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
                  This number will be contacted automatically during an SOS alert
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
              aria-label={isSubmitting ? 'Finalizing your setup, please wait' : 'Finish setup and launch your dashboard'}
            >
              {isSubmitting && <ButtonSpinner />}
              {isSubmitting ? 'Finalizing Setup…' : 'Finish & Launch Dashboard 🎉'}
            </button>
            <button
              type="button"
              onClick={handleBack}
              className="onboarding-btn onboarding-btn--secondary"
              disabled={isSubmitting}
              aria-label="Go back to step 2 of 3"
            >
              &larr; Back
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
