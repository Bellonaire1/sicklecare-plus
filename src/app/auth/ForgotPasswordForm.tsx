'use client';

import { useState } from 'react';
import ButtonSpinner from '@/components/ButtonSpinner';
import PasswordInput from '@/components/PasswordInput';

type ForgotStep = 'email' | 'code' | 'success';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkPassword(password: string) {
  return {
    minLength: password.length >= 8,
    lowercase: /[a-z]/.test(password),
    uppercase: /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[*#@\-_]/.test(password),
  };
}

export default function ForgotPasswordForm({ onBackToSignIn, csrfToken: initialCsrfToken }: { onBackToSignIn: () => void; csrfToken: string }) {
  const [step, setStep] = useState<ForgotStep>('email');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [codeError, setCodeError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [serverError, setServerError] = useState('');
  const [csrfToken, setCsrfToken] = useState(initialCsrfToken);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const passwordChecks = checkPassword(password);
  const isPasswordComplete = Object.values(passwordChecks).every(Boolean);

  const ensureCsrfToken = async (): Promise<string> => {
    if (csrfToken) return csrfToken;
    try {
      const res = await fetch('/api/auth/csrf');
      const data = await res.json();
      const token = typeof data.csrfToken === 'string' ? data.csrfToken : '';
      setCsrfToken(token);
      return token;
    } catch {
      return '';
    }
  };

  const sendCode = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setEmailError('');
    setServerError('');

    if (!email.trim()) {
      setEmailError('Email cannot be empty');
      document.getElementById('forgot-email')?.focus();
      return;
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      setEmailError('Enter a valid email address');
      document.getElementById('forgot-email')?.focus();
      return;
    }

    setIsSendingCode(true);
    try {
      const token = await ensureCsrfToken();
      if (!token) {
        setServerError('Security verification failed. Please refresh and try again.');
        return;
      }
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setStep('code');
      } else {
        setServerError(data.message || 'Something went wrong. Please try again.');
      }
    } catch {
      setServerError('Network error. Please try again.');
    } finally {
      setIsSendingCode(false);
    }
  };

  const resendCode = async () => {
    setServerError('');
    setIsSendingCode(true);
    try {
      const token = await ensureCsrfToken();
      if (!token) {
        setServerError('Security verification failed. Please refresh and try again.');
        return;
      }
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setServerError(data.message || 'Something went wrong. Please try again.');
      }
    } catch {
      setServerError('Network error. Please try again.');
    } finally {
      setIsSendingCode(false);
    }
  };

  const resetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCodeError('');
    setPasswordError('');
    setConfirmError('');
    setServerError('');

    const codeDigits = code.replace(/\D/g, '');
    if (codeDigits.length !== 6) {
      setCodeError('Enter the 6-digit code from your email');
      document.getElementById('forgot-code')?.focus();
      return;
    }
    if (!isPasswordComplete) {
      setPasswordError('Password does not meet the requirements below');
      document.getElementById('forgot-password')?.focus();
      return;
    }
    if (password !== confirmPassword) {
      setConfirmError('Passwords do not match');
      document.getElementById('forgot-confirm')?.focus();
      return;
    }

    setIsResetting(true);
    try {
      const token = await ensureCsrfToken();
      if (!token) {
        setServerError('Security verification failed. Please refresh and try again.');
        return;
      }
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ email: email.trim(), code, password }),
      });
      const data = await res.json();
      if (res.ok) {
        setStep('success');
      } else {
        setServerError(data.message || 'Could not reset your password. Please try again.');
      }
    } catch {
      setServerError('Network error. Please try again.');
    } finally {
      setIsResetting(false);
    }
  };

  if (step === 'success') {
    return (
      <div className="auth-form">
        <div className="auth-success" role="status">
          Your password has been reset. You can now sign in with your new password.
        </div>
        <button type="button" className="sc-btn sc-btn--primary auth-submit-btn" onClick={onBackToSignIn}>
          Back to Sign In
        </button>
      </div>
    );
  }

  return (
    <form
      className="auth-form"
      method="post"
      action={step === 'email' ? '/api/auth/forgot-password' : '/api/auth/reset-password'}
      onSubmit={step === 'email' ? sendCode : resetPassword}
      noValidate
    >
      {serverError && (
        <div className="auth-error" role="alert">
          {serverError}
        </div>
      )}

      {step === 'email' && (
        <>
          <div className="sc-input-group">
            <label htmlFor="forgot-email" className="sc-label">Email address <span className="required-mark" aria-hidden="true">*</span></label>
            <input
              type="email"
              id="forgot-email"
              name="email"
              className={`sc-input${emailError ? ' is-error' : ''}`}
              placeholder="you@example.com"
              required
              autoComplete="email"
              value={email}
              aria-describedby={emailError ? 'forgot-email-error' : undefined}
              aria-invalid={Boolean(emailError)}
              onChange={(e) => {
                const val = e.target.value;
                setEmail(val);
                if (emailError && EMAIL_REGEX.test(val.trim())) {
                  setEmailError('');
                }
              }}
            />
            {emailError && (
              <span id="forgot-email-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                {emailError}
              </span>
            )}
          </div>

          <button type="submit" className="sc-btn sc-btn--primary auth-submit-btn" disabled={isSendingCode} aria-label={isSendingCode ? 'Sending reset code, please wait' : 'Send a password reset code to your email'}>
            {isSendingCode && <ButtonSpinner />}
            {isSendingCode ? 'Sending…' : 'Send Reset Code'}
          </button>

          <p className="auth-alt-text">
            Remembered your password?{' '}
            <button
              type="button"
              className="auth-link-btn"
              onClick={onBackToSignIn}
              aria-label="Cancel password reset and go back to sign in"
            >
              Back to Sign In
            </button>
          </p>
        </>
      )}

      {step === 'code' && (
        <>
          <div className="auth-success" role="status">
             If an account exists for {email.trim()}, a reset code may arrive by email. Codes expire in 15 minutes. If you do not receive one, check the address or try again later.
          </div>

          <div className="sc-input-group">
            <label htmlFor="forgot-code" className="sc-label">Reset code <span className="required-mark" aria-hidden="true">*</span></label>
            <input
              type="text"
              id="forgot-code"
              name="code"
              className={`sc-input${codeError ? ' is-error' : ''}`}
              placeholder="6-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={code}
              aria-describedby={codeError ? 'forgot-code-error' : 'forgot-code-hint'}
              aria-invalid={Boolean(codeError)}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
            {codeError ? (
              <span id="forgot-code-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                {codeError}
              </span>
            ) : (
              <span id="forgot-code-hint" className="auth-input-hint">Enter the 6-digit code from your email</span>
            )}
            <button
              type="button"
              className="auth-forgot-link"
              onClick={resendCode}
              disabled={isSendingCode}
              aria-label="Resend the 6-digit password reset code to your email"
            >
              {isSendingCode ? 'Sending…' : "Didn't get it? Resend code"}
            </button>
          </div>

          <div className="sc-input-group">
            <label htmlFor="forgot-password" className="sc-label">New password <span className="required-mark" aria-hidden="true">*</span></label>
            <PasswordInput
              id="forgot-password"
              name="password"
              error={Boolean(passwordError)}
              placeholder="At least 8 characters"
              required
              autoComplete="new-password"
              value={password}
              aria-describedby={passwordError ? 'forgot-password-error' : 'forgot-password-reqs'}
              aria-invalid={Boolean(passwordError)}
              onChange={(e) => setPassword(e.target.value)}
            />
            {passwordError ? (
              <span id="forgot-password-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                {passwordError}
              </span>
            ) : password ? (
              <ul id="forgot-password-reqs" className="auth-password-reqs" aria-label="Password requirements remaining">
                {!passwordChecks.lowercase && <li>Contains a lowercase letter</li>}
                {!passwordChecks.uppercase && <li>Contains an uppercase letter</li>}
                {!passwordChecks.number && <li>Contains a number</li>}
                {!passwordChecks.special && <li>Contains a special character (*#@-_)</li>}
                {passwordChecks.lowercase && passwordChecks.uppercase && passwordChecks.number && passwordChecks.special && !passwordChecks.minLength && <li>Minimum of 8 characters</li>}
              </ul>
            ) : null}
          </div>

          <div className="sc-input-group">
            <label htmlFor="forgot-confirm" className="sc-label">Confirm new password <span className="required-mark" aria-hidden="true">*</span></label>
            <input
              type="password"
              id="forgot-confirm"
              name="confirmPassword"
              className={`sc-input${confirmError ? ' is-error' : ''}`}
              placeholder="Re-enter your new password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              aria-describedby={confirmError ? 'forgot-confirm-error' : undefined}
              aria-invalid={Boolean(confirmError)}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            {confirmError && (
              <span id="forgot-confirm-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                {confirmError}
              </span>
            )}
          </div>

          <button
            type="submit"
            className="sc-btn sc-btn--primary auth-submit-btn"
            disabled={isResetting}
            aria-label={isResetting ? 'Resetting your password, please wait' : 'Reset your password'}
          >
            {isResetting && <ButtonSpinner />}
            {isResetting ? 'Resetting…' : 'Reset Password'}
          </button>

          <p className="auth-alt-text">
            Remembered your password?{' '}
            <button
              type="button"
              className="auth-link-btn"
              onClick={onBackToSignIn}
              aria-label="Cancel password reset and go back to sign in"
            >
              Back to Sign In
            </button>
          </p>
        </>
      )}
    </form>
  );
}
