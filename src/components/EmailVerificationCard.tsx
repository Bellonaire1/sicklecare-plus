'use client';

import React, { useEffect, useRef, useState } from 'react';

interface EmailVerificationCardProps {
  userEmail?: string;
  onVerified?: () => void;
  onDismiss?: () => void;
}

const RESEND_COOLDOWN_SECONDS = 60;
const SNACKBAR_DURATION_MS = 8000;

const formatCountdown = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function EmailVerificationCard({ userEmail, onVerified, onDismiss }: EmailVerificationCardProps) {
  const [code, setCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  // The countdown starts as soon as the form appears: whichever code is current
  // (sent at registration or via resend) is usable for 60 seconds. Once it lapses,
  // the only action is to request a new code.
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN_SECONDS);
  // The snackbar appears as soon as the form does, since a code was just sent.
  const [snackbar, setSnackbar] = useState<string | null>('Verification Code Sent! Check Email');
  const snackbarTimerRef = useRef<number | null>(null);

  const codeLocked = countdown === 0;

  useEffect(() => {
    if (countdown <= 0) return;
    const interval = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [countdown]);

  // Auto-dismiss the snackbar after 8 seconds. Runs whenever the message is set,
  // so the initial mount and each resend both get exactly one 8-second display.
  useEffect(() => {
    if (snackbar === null) return;
    if (snackbarTimerRef.current) window.clearTimeout(snackbarTimerRef.current);
    snackbarTimerRef.current = window.setTimeout(() => setSnackbar(null), SNACKBAR_DURATION_MS);
    return () => {
      if (snackbarTimerRef.current) window.clearTimeout(snackbarTimerRef.current);
    };
  }, [snackbar]);

  const showSnackbar = (message: string) => setSnackbar(message);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode }),
      });

      const data = await res.json();

      if (res.ok) {
        setIsSuccess(true);
      } else {
        setError(data.message || 'Invalid or expired verification code');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendCode = async () => {
    setIsResending(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/send-verification', {
        method: 'POST',
      });

      const data = await res.json();

      if (res.ok) {
        setCountdown(RESEND_COOLDOWN_SECONDS);
        setCode('');
        showSnackbar('Verification Code Sent! Check Email');
      } else {
        setError(data.message || 'Failed to send verification email.');
      }
    } catch {
      setError('Network error while requesting resend.');
    } finally {
      setIsResending(false);
    }
  };

  // Show the success banner for 10 seconds, then hand off to the parent so it
  // can hide the card. Delaying onVerified means the confirmation is fully
  // rendered and visible before it is dismissed.
  useEffect(() => {
    if (!isSuccess) return;
    const timer = window.setTimeout(() => {
      if (onVerified) onVerified();
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [isSuccess, onVerified]);

  return (
    <>
      {isSuccess ? (
        <div
          className="sc-card"
          style={{
            backgroundColor: 'var(--color-roles-surface-container)',
            color: 'var(--color-roles-on-surface-variant)',
            border: '1px solid var(--color-roles-neutral-variant-container)',
            borderLeft: '4px solid var(--color-roles-secondary)',
            marginBottom: 'var(--spacing-collection-large-spacing)',
          }}
          role="status"
          aria-label="Email successfully verified"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-collection-medium-spacing)' }}>
            <span style={{ fontSize: '24px' }} aria-hidden="true">✓</span>
            <div>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>
                Email Verified
              </h3>
              <p className="text-body" style={{ margin: '4px 0 0 0', opacity: 0.9 }}>
                Your email address has been verified.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="sc-card"
          style={{
            backgroundColor: 'var(--color-roles-surface-container)',
            color: 'var(--color-roles-on-surface-variant)',
            marginBottom: 'var(--spacing-collection-large-spacing)',
            padding: 'var(--spacing-collection-extra-large-spacing)',
            borderRadius: 'var(--spacing-collection-medium-spacing)',
            border: '1px solid var(--color-roles-neutral-variant-container)',
            position: 'relative',
          }}
          role="region"
          aria-label="Email Verification Section"
        >
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="sc-card-close"
              aria-label="Dismiss email verification reminder"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-collection-small-spacing)' }}>
            <h2 className="sc-card-title" style={{ margin: 0, color: 'inherit', paddingRight: '36px' }}>
              Verify Your Email Address
            </h2>
            {!codeLocked && (
              <p className="text-body" style={{ margin: 0, color: 'inherit', opacity: 0.9 }}>
                We sent a verification code to {userEmail ? <strong>{userEmail}</strong> : 'your email address'}. Use the code from the latest email (subject: &quot;Verify Your Email — Sickle Care+&quot;). The code is valid for 60 seconds — use it before the timer runs out.
              </p>
            )}
          </div>

          {!codeLocked && (
            <span
              id="verify-code-status"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--spacing-collection-extra-small-spacing)',
                fontSize: 'var(--typography-body-medium-fontsize)',
                color: 'var(--color-roles-on-surface-variant)',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: 'var(--color-roles-primary)',
                  flexShrink: 0,
                }}
              />
              {`Code expires in ${formatCountdown(countdown)}`}
            </span>
          )}

          {error && (
            <div
              style={{
                marginTop: 'var(--spacing-collection-medium-spacing)',
                padding: 'var(--spacing-collection-small-spacing) var(--spacing-collection-medium-spacing)',
                borderRadius: 'var(--spacing-collection-small-spacing)',
                backgroundColor: 'var(--color-roles-error-container)',
                color: 'var(--color-roles-on-error-container)',
                fontSize: 'var(--typography-body-medium-fontsize)',
              }}
              role="alert"
            >
              {error}
            </div>
          )}

          {codeLocked ? (
            <>
              <button
                type="button"
                onClick={handleResendCode}
                disabled={isResending}
                className="sc-btn"
                style={{
                  alignSelf: 'flex-start',
                  backgroundColor: 'transparent',
                  border: '1px solid var(--color-roles-neutral-variant-container)',
                  color: 'var(--color-roles-on-surface-variant)',
                }}
                aria-label={isResending ? "Resending verification code, please wait" : "Resend Verification Code"}
              >
                {isResending ? 'Sending...' : 'Resend Code'}
              </button>
              <div
                role="alert"
                style={{
                  padding: 'var(--spacing-collection-small-spacing) var(--spacing-collection-medium-spacing)',
                  borderRadius: 'var(--spacing-collection-small-spacing)',
                  backgroundColor: 'var(--color-roles-error-container)',
                  color: 'var(--color-roles-on-error-container)',
                  fontSize: 'var(--typography-body-medium-fontsize)',
                  alignSelf: 'flex-start',
                }}
              >
                Your verification code has expired. Request a new one to continue.
              </div>
            </>
          ) : (
            <form
              onSubmit={handleVerify}
              style={{
                marginTop: 'var(--spacing-collection-large-spacing)',
                display: 'flex',
                gap: 'var(--spacing-collection-medium-spacing)',
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Enter 6-digit code"
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                className="sc-input"
                style={{ width: '180px', letterSpacing: '2px', fontWeight: 600 }}
                aria-label="6-digit verification code"
                aria-describedby="verify-code-status"
              />

              <button
                type="submit"
                disabled={isSubmitting}
                className="sc-btn sc-btn--primary"
                aria-label={isSubmitting ? "Verifying email, please wait" : "Verify Email"}
              >
                {isSubmitting ? 'Verifying...' : 'Verify Email'}
              </button>

              <button
                type="button"
                onClick={handleResendCode}
                disabled={isResending || countdown > 0}
                className="sc-btn"
                style={{
                  backgroundColor: 'transparent',
                  border: '1px solid var(--color-roles-neutral-variant-container)',
                  color: 'var(--color-roles-on-surface-variant)',
                }}
                aria-label={isResending ? "Resending verification code, please wait" : countdown > 0 ? `Resend verification code in ${countdown} seconds` : "Resend Verification Code"}
              >
                {isResending ? 'Sending...' : countdown > 0 ? `Resend in ${countdown}s` : 'Resend Code'}
              </button>
            </form>
          )}
        </div>
      )}

      {snackbar && (
        <div className="sc-snackbar" role="status">
          {snackbar}
        </div>
      )}
    </>
  );
}

export default EmailVerificationCard;
