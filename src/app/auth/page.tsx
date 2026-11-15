'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import PasswordInput from '@/components/PasswordInput';
import ButtonSpinner from '@/components/ButtonSpinner';
import ForgotPasswordForm from './ForgotPasswordForm';
import '@/styles/auth.css';

type AuthMode = 'login' | 'register' | 'forgot';

function AuthFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const paramMode = searchParams.get('mode');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [regValues, setRegValues] = useState({ name: '', email: '', password: '', dateOfBirth: '', role: 'WARRIOR' });
  const [loginValues, setLoginValues] = useState({ email: '', password: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [csrfToken, setCsrfToken] = useState('');
  const titleRef = useRef<HTMLHeadingElement>(null);

  const mode: AuthMode = paramMode === 'register' ? 'register' : paramMode === 'forgot' ? 'forgot' : 'login';

  // Manage focus when switching tabs
  useEffect(() => {
    // Small timeout ensures the DOM has updated and elements are visible before focusing
    const timer = setTimeout(() => {
      titleRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [mode]);

  useEffect(() => {
    fetch('/api/auth/csrf')
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.csrfToken === 'string') setCsrfToken(data.csrfToken);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (mode === 'login') {
      document.title = 'Sign In | Sickle Care+';
    } else if (mode === 'register') {
      document.title = 'Create Account | Sickle Care+';
    } else {
      document.title = 'Reset Password | Sickle Care+';
    }
  }, [mode]);

  /** Returns today's date as YYYY-MM-DD for the DOB max attribute */
  const todayISO = new Date().toISOString().split('T')[0];

  const switchMode = (newMode: AuthMode) => {
    setError('');
    setFieldErrors({});
    router.replace(`/auth?mode=${newMode}`, { scroll: false });
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>, label: string) => {
    /* Trim trailing (and leading) spaces from the input value */
    const trimmed = e.target.value.trim();
    e.target.value = trimmed;

    if (!trimmed) {
      setFieldErrors((prev) => ({ ...prev, [e.target.name]: `${label} cannot be empty` }));
      return;
    }
    /* For the name field, also enforce the at-least-2-words rule on blur */
    if (e.target.name === 'name') {
      const words = trimmed.split(/\s+/).filter(Boolean);
      if (words.length < 2) {
        setFieldErrors((prev) => ({ ...prev, name: 'Please enter at least first and last name' }));
        return;
      }
    }
    setFieldErrors((prev) => ({ ...prev, [e.target.name]: '' }));
  };

  /** Real-time validation for Full Name — letters/spaces only, minimum 2 words */
  const handleRegFieldChange = (field: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setRegValues(prev => ({ ...prev, [field]: e.target.value }));
  };

  const handleNameInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setRegValues(prev => ({ ...prev, name: value }));
    const hasInvalidChars = /[^a-zA-Z\s]/.test(value);
    if (hasInvalidChars) {
      setFieldErrors((prev) => ({ ...prev, name: 'Full Name Must Use Only Letters' }));
    } else if (!value.trim()) {
      setFieldErrors((prev) => ({ ...prev, name: 'Full Name cannot be empty' }));
    } else {
      const words = value.trim().split(/\s+/).filter(Boolean);
      if (words.length < 2) {
        setFieldErrors((prev) => ({ ...prev, name: 'Please enter at least first and last name' }));
      } else {
        setFieldErrors((prev) => ({ ...prev, name: '' }));
      }
    }
  };

  /** Real-time email validation — show error until a valid domain is present after @ */
  const handleEmailInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setRegValues(prev => ({ ...prev, email: value }));
    if (!value.trim()) {
      setFieldErrors((prev) => ({ ...prev, email: 'Email cannot be empty' }));
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
      setFieldErrors((prev) => ({ ...prev, email: 'Enter A Valid Email Address' }));
    } else {
      setFieldErrors((prev) => ({ ...prev, email: '' }));
    }
  };

  const passwordChecks = {
    minLength: regValues.password.length >= 8,
    lowercase: /[a-z]/.test(regValues.password),
    uppercase: /[A-Z]/.test(regValues.password),
    number: /[0-9]/.test(regValues.password),
    special: /[*#@\-_]/.test(regValues.password),
  };
  const isRegisterComplete = Boolean(regValues.name && regValues.email && regValues.password && regValues.dateOfBirth && regValues.role && Object.values(passwordChecks).every(Boolean));
  const isLoginComplete = Boolean(loginValues.email && loginValues.password);

  const handleLoginFieldChange = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setLoginValues(prev => ({ ...prev, [field]: e.target.value }));
  };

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

  const handleLoginSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    const formData = new FormData(e.currentTarget);
    const email = (formData.get('email') as string).trim();
    const password = (formData.get('password') as string).trim();

    try {
      const token = await ensureCsrfToken();
      if (!token) {
        setError('Security verification failed. Please refresh and try again.');
        return;
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ email, password }),
      });

      if (res.ok) {
        router.push('/dashboard');
      } else {
        const data = await res.json();
        setError(data.message || 'Incorrect email or password. Please try again or reset your password.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    const formData = new FormData(e.currentTarget);
    const email = (formData.get('email') as string).trim();
    const password = (formData.get('password') as string).trim();
    const fullName = (formData.get('name') as string).trim();
    const role = (formData.get('role') as string).trim();
    const dateOfBirth = (formData.get('dateOfBirth') as string).trim();

    /* Parse name parts: first [middle...] last */
    const nameParts = fullName.split(/\s+/).filter(Boolean);
    if (nameParts.length < 2) {
      setFieldErrors((prev) => ({ ...prev, name: 'Please enter at least first and last name' }));
      setIsSubmitting(false);
      return;
    }

    const firstName = nameParts[0];
    const lastName = nameParts[nameParts.length - 1];
    /* Everything between first and last is treated as the middle name */
    const middleName = nameParts.length > 2 ? nameParts.slice(1, -1).join(' ') : undefined;
    /* Store the display name as the full string the user typed */
    const name = fullName;

    try {
      const token = await ensureCsrfToken();
      if (!token) {
        setError('Security verification failed. Please refresh and try again.');
        return;
      }

      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify({ email, password, name, firstName, middleName, lastName, role, dateOfBirth }),
      });

      if (res.ok) {
        /* Send all newly created accounts through the 3-step onboarding flow */
        router.push('/onboarding/step-1');
      } else {
        const data = await res.json();
        setError(data.message || 'Registration failed');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      {/* Route Announcer for Screen Readers */}
      <div 
        aria-live="polite" 
        style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0,0,0,0)' }}
      >
        {mode === 'login' ? 'Navigated to Sign In' : mode === 'register' ? 'Navigated to Create Account' : 'Navigated to Reset Password'}
      </div>

      {/* Decorative background shapes */}
      <div className="auth-bg-shape auth-bg-shape--1" aria-hidden="true" />
      <div className="auth-bg-shape auth-bg-shape--2" aria-hidden="true" />

      <div className="auth-container">
        {/* Brand panel — visible on desktop */}
        <aside className="auth-brand">
          <div className="auth-brand-content">
            <Link href="/" style={{ textDecoration: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <svg
                className="auth-brand-icon"
                width="48"
                height="48"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
              <h2 className="auth-brand-title">Sickle Care+</h2>
            </Link>
            <p className="auth-brand-tagline">Your health companion</p>
            <p className="auth-brand-description">
              AI-assisted crisis prevention, care coordination, and emergency response for sickle cell warriors.
            </p>

            <div className="auth-brand-toggle">
              {mode === 'login' ? (
                <>
                  <p className="auth-brand-toggle-text">New here?</p>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="sc-btn auth-brand-btn"
                    aria-label="Switch to account registration form"
                  >
                    Create Account
                  </button>
                </>
              ) : (
                <>
                  <p className="auth-brand-toggle-text">Already a member?</p>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="sc-btn auth-brand-btn"
                    aria-label="Switch to sign in form"
                  >
                    Sign In
                  </button>
                </>
              )}
            </div>
          </div>
        </aside>

        {/* Form section */}
        <div className="auth-form-section">
          {/* Mobile brand logo */}
          <div className="auth-mobile-brand">
            <Link href="/" className="auth-mobile-brand-link">
              <svg
                className="auth-mobile-brand-icon"
                width="32"
                height="32"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
              <span className="auth-mobile-brand-title">Sickle Care+</span>
            </Link>
          </div>

          {/* Mobile tab bar */}
          {mode !== 'forgot' && (
            <div className="auth-tabs" role="tablist" aria-label="Authentication modes">
              <button
                type="button"
                role="tab"
                id="tab-login"
                aria-selected={mode === 'login'}
                aria-controls="panel-login"
                className={`auth-tab ${mode === 'login' ? 'auth-tab--active' : ''}`}
                onClick={() => switchMode('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                id="tab-register"
                aria-selected={mode === 'register'}
                aria-controls="panel-register"
                className={`auth-tab ${mode === 'register' ? 'auth-tab--active' : ''}`}
                onClick={() => switchMode('register')}
              >
                Register
              </button>
            </div>
          )}

          <h1 
            ref={titleRef} 
            tabIndex={-1} 
            className="auth-panel-title"
            style={{ outline: 'none' }}
          >
            {mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create your account' : 'Reset your password'}
          </h1>
          <p className="auth-panel-subtitle">
            {mode === 'login'
              ? 'Sign in to continue managing your care.'
              : mode === 'register'
                ? 'Join the Sickle Care+ community today.'
                : "We'll email you a code to reset your password."}
          </p>
          {mode !== 'forgot' && <p className="auth-form-note">Fields marked with * are required.</p>}

          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          {/* Conditional rendering of Login / Register / Forgot form */}
          {mode === 'forgot' ? (
            <ForgotPasswordForm onBackToSignIn={() => switchMode('login')} csrfToken={csrfToken} />
          ) : mode === 'login' ? (
            <form key="login-form" id="panel-login" role="tabpanel" aria-labelledby="tab-login" onSubmit={handleLoginSubmit} className="auth-form">
              <div className="sc-input-group">
                <label htmlFor="login-email" className="sc-label">Email <span className="required-mark" aria-hidden="true">*</span></label>
                <input
                  type="email"
                  id="login-email"
                  name="email"
                  className={`sc-input${fieldErrors.email ? ' is-error' : ''}`}
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                  autoFocus
                  suppressHydrationWarning
                  aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                  aria-invalid={Boolean(fieldErrors.email)}
                  onBlur={(e) => handleBlur(e, 'Email')}
                  onChange={handleLoginFieldChange('email')}
                />
                {fieldErrors.email && (
                  <span id="login-email-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                    {fieldErrors.email}
                  </span>
                )}
              </div>

              <div className="sc-input-group">
                <div className="sc-label-row">
                  <label htmlFor="login-password" className="sc-label">Password <span className="required-mark" aria-hidden="true">*</span></label>
                  <button
                    type="button"
                    className="auth-forgot-link"
                    onClick={() => switchMode('forgot')}
                    aria-label="Forgot your password? Reset it here"
                  >
                    Forgot password?
                  </button>
                </div>
                <PasswordInput
                  id="login-password"
                  name="password"
                  error={Boolean(fieldErrors.password)}
                  placeholder="At least 8 characters"
                  required
                  autoComplete="current-password"
                  suppressHydrationWarning
                  aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                  aria-invalid={Boolean(fieldErrors.password)}
                  onBlur={(e) => handleBlur(e, 'Password')}
                  onChange={handleLoginFieldChange('password')}
                />
                {fieldErrors.password && (
                  <span id="login-password-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                    {fieldErrors.password}
                  </span>
                )}
              </div>

              <button type="submit" className="sc-btn sc-btn--primary auth-submit-btn" disabled={!isLoginComplete || isSubmitting} suppressHydrationWarning aria-label={isSubmitting ? 'Signing in, please wait' : 'Sign in to your account'}>
                {isSubmitting && <ButtonSpinner />}
                {isSubmitting ? 'Signing in…' : 'Sign In'}
              </button>

              <div className="auth-divider" aria-hidden="true">
                <span className="auth-divider-text">or sign in with</span>
              </div>

              {/* Google OAuth — not yet implemented */}
              <button
                type="button"
                className="auth-google-btn"
                disabled
                aria-label="Sign in with Google — coming soon"
                title="Google sign-in is coming soon"
                style={{ opacity: 0.5, cursor: 'not-allowed' }}
              >
                <svg className="auth-google-icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                </svg>
                Google <span style={{ fontSize: '0.75rem', marginLeft: '4px', opacity: 0.7 }}>(coming soon)</span>
              </button>

              <p className="auth-alt-text">
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="auth-link-btn"
                  aria-label="Go to account registration form"
                >
                  Register here
                </button>
              </p>
            </form>
          ) : (
            <form key="register-form" id="panel-register" role="tabpanel" aria-labelledby="tab-register" onSubmit={handleRegisterSubmit} className="auth-form">
              <div className="sc-input-group">
                <label htmlFor="reg-name" className="sc-label">Full Name <span className="required-mark" aria-hidden="true">*</span></label>
                <input
                  type="text"
                  id="reg-name"
                  name="name"
                  className={`sc-input${fieldErrors.name ? ' is-error' : ''}`}
                  placeholder="e.g. Amara Osei"
                  required
                  autoComplete="name"
                  suppressHydrationWarning
                  aria-describedby={fieldErrors.name ? 'reg-name-error' : 'reg-name-hint'}
                  aria-invalid={Boolean(fieldErrors.name)}
                  onBlur={(e) => handleBlur(e, 'Full Name')}
                  onChange={handleNameInput}
                />
                {fieldErrors.name ? (
                  <span id="reg-name-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                    {fieldErrors.name}
                  </span>
                ) : (
                  <span id="reg-name-hint" className="auth-input-hint">First and last name required</span>
                )}
              </div>

              <div className="sc-input-group">
                <label htmlFor="reg-email" className="sc-label">Email address <span className="required-mark" aria-hidden="true">*</span></label>
                <input
                  type="email"
                  id="reg-email"
                  name="email"
                  className={`sc-input${fieldErrors.email ? ' is-error' : ''}`}
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                  suppressHydrationWarning
                  aria-describedby={fieldErrors.email ? 'reg-email-error' : undefined}
                  aria-invalid={Boolean(fieldErrors.email)}
                  onBlur={(e) => handleBlur(e, 'Email')}
                  onChange={handleEmailInput}
                />
                {fieldErrors.email && (
                  <span id="reg-email-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                    {fieldErrors.email}
                  </span>
                )}
              </div>

              <div className="sc-input-group">
                <label htmlFor="reg-password" className="sc-label">Password <span className="required-mark" aria-hidden="true">*</span></label>
                <PasswordInput
                  id="reg-password"
                  name="password"
                  error={Boolean(fieldErrors.password)}
                  placeholder="At least 8 characters"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  suppressHydrationWarning
                  aria-describedby={fieldErrors.password ? 'reg-password-error' : 'reg-password-reqs'}
                  aria-invalid={Boolean(fieldErrors.password)}
                  onBlur={(e) => handleBlur(e, 'Password')}
                  onChange={handleRegFieldChange('password')}
                />
                {fieldErrors.password ? (
                  <span id="reg-password-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                    {fieldErrors.password}
                  </span>
                ) : regValues.password ? (
                  <ul id="reg-password-reqs" className="auth-password-reqs" aria-label="Password requirements remaining">
                    {!passwordChecks.lowercase && <li>Contains a lowercase letter</li>}
                    {!passwordChecks.uppercase && <li>Contains an uppercase letter</li>}
                    {!passwordChecks.number && <li>Contains a number</li>}
                    {!passwordChecks.special && <li>Contains a special character (*#@-_)</li>}
                    {passwordChecks.lowercase && passwordChecks.uppercase && passwordChecks.number && passwordChecks.special && !passwordChecks.minLength && <li>Minimum of 8 characters</li>}
                  </ul>
                ) : null}
              </div>

              <div className="sc-input-group">
                <label htmlFor="reg-dob" className="sc-label">Date of Birth <span className="required-mark" aria-hidden="true">*</span></label>
                <input
                  type="date"
                  id="reg-dob"
                  name="dateOfBirth"
                  className={`sc-input${fieldErrors.dateOfBirth ? ' is-error' : ''}`}
                  required
                  max={todayISO}
                  suppressHydrationWarning
                  aria-describedby={fieldErrors.dateOfBirth ? 'reg-dob-error' : 'reg-dob-hint'}
                  aria-invalid={Boolean(fieldErrors.dateOfBirth)}
                  onBlur={(e) => handleBlur(e, 'Date of Birth')}
                  onChange={handleRegFieldChange('dateOfBirth')}
                />
                {fieldErrors.dateOfBirth ? (
                  <span id="reg-dob-error" className="auth-input-hint" style={{ color: 'var(--color-roles-error)' }} role="alert">
                    {fieldErrors.dateOfBirth}
                  </span>
                ) : (
                  <span id="reg-dob-hint" className="auth-input-hint">Collected for age verification only</span>
                )}
              </div>

              <div className="sc-input-group">
                <label htmlFor="reg-role" className="sc-label">I am a... <span className="required-mark" aria-hidden="true">*</span></label>
                <div className="sc-select-wrapper">
                  <select
                    id="reg-role"
                    name="role"
                    className="sc-input sc-select"
                    required
                    suppressHydrationWarning
                    aria-describedby="reg-role-hint"
                    onBlur={(e) => handleBlur(e, 'Role')}
                    onChange={handleRegFieldChange('role')}
                  >
                    <option value="WARRIOR">Warrior — I live with sickle cell disease</option>
                    <option value="CAREGIVER">Caregiver — I support someone with sickle cell</option>
                    <option value="PROVIDER">Healthcare Provider — I am a clinician or nurse</option>
                  </select>
                </div>
                <span id="reg-role-hint" className="auth-input-hint">Your role determines which features are available to you</span>
              </div>

              <button
                type="submit"
                className="sc-btn sc-btn--primary auth-submit-btn"
                disabled={!isRegisterComplete || isSubmitting}
                suppressHydrationWarning
                aria-label={isSubmitting ? 'Creating your account, please wait' : 'Create your Sickle Care+ account'}
              >
                {isSubmitting && <ButtonSpinner />}
                {isSubmitting ? 'Creating account…' : 'Create Account'}
              </button>

              <div className="auth-divider" aria-hidden="true">
                <span className="auth-divider-text">or register with</span>
              </div>

              {/* Google OAuth — not yet implemented */}
              <button
                type="button"
                className="auth-google-btn"
                disabled
                aria-label="Register with Google — coming soon"
                title="Google registration is coming soon"
                style={{ opacity: 0.5, cursor: 'not-allowed' }}
              >
                <svg className="auth-google-icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                </svg>
                Google <span style={{ fontSize: '0.75rem', marginLeft: '4px', opacity: 0.7 }}>(coming soon)</span>
              </button>

              {/* Privacy & Terms notice — required for a healthcare app collecting medical data */}
              <p className="auth-input-hint" style={{ textAlign: 'center', marginTop: '8px' }}>
                By creating an account you agree to our{' '}
                <a href="/privacy" className="auth-link-btn" aria-label="Read our privacy policy">Privacy Policy</a>
                {' '}and{' '}
                <a href="/terms" className="auth-link-btn" aria-label="Read our terms of service">Terms of Service</a>.
              </p>

              <p className="auth-alt-text">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="auth-link-btn"
                  aria-label="Go to sign in form"
                >
                  Sign in here
                </button>
              </p>
            </form>
          )}
        </div>
      </div>

      <footer className="auth-footer">
        © 2026 Sickle Care+. All rights reserved.
      </footer>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="auth-page">
          <div className="auth-container">
            <div className="auth-form-section" style={{ justifyContent: 'center', alignItems: 'center', minHeight: '300px' }}>
              <p className="auth-panel-subtitle">Loading...</p>
            </div>
          </div>
        </div>
      }
    >
      <AuthFormContent />
    </Suspense>
  );
}
