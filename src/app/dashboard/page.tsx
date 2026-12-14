'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { EmailVerificationCard } from '@/components/EmailVerificationCard';
import CelebrationConfetti from '@/components/CelebrationConfetti';
import { setActiveUserId } from '@/lib/offline/healthLogs';
import './screens.css';

interface UserData {
  id: string;
  email: string;
  name: string;
  role: string;
  emailVerified?: boolean;
}

function greetingName(user: UserData | null): string {
  if (user?.name) return user.name;
  if (user?.role === 'CAREGIVER') return 'Caregiver';
  if (user?.role === 'PROVIDER') return 'Provider';
  return 'Warrior';
}

// Dismissal lives in sessionStorage (not localStorage) on purpose: it hides the
// reminder only for the current browser session. A new session shows it again
// until the email is actually verified.
const VERIFY_DISMISS_KEY = 'sc_verify_email_dismissed';

function EmailVerificationBlock({ user, onVerified }: { user: UserData; onVerified: () => void }) {
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return sessionStorage.getItem(VERIFY_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [deliveryWarning] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return sessionStorage.getItem('sc_verification_delivery_warning') === '1';
    } catch {
      return false;
    }
  });

  if (user.emailVerified === false && !dismissed) {
    return (
      <>
        {deliveryWarning && (
          <div className="status-banner status-banner--error" role="alert">
            Your account was created, but delivery of the verification email was not confirmed. Request a new code below after email delivery is available.
          </div>
        )}
        <details className="dashboard-verification-disclosure">
        <summary>Verify your email <span>Open verification form</span></summary>
        <EmailVerificationCard
          userEmail={user.email}
          onVerified={onVerified}
          onDismiss={() => {
            try {
              sessionStorage.setItem(VERIFY_DISMISS_KEY, '1');
            } catch {
              // sessionStorage may be unavailable; dismissal still holds this render
            }
            setDismissed(true);
          }}
        />
        </details>
      </>
    );
  }
  return null;
}

function DashboardTopBar({ user }: { user: UserData }) {
  return (
    <div className="dashboard-welcome-bar">
      <div className="dashboard-welcome-copy">
        <p className="dashboard-eyebrow">Your care space</p>
        <h1>Welcome back, {greetingName(user)}</h1>
      </div>
    </div>
  );
}

function CareToolIcon({ type }: { type: 'symptom' | 'hydration' | 'medication' | 'medical-id' | 'genotype' }): React.JSX.Element {
  const shared = { viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false };
  if (type === 'hydration') return <svg {...shared}><path d="M12 3s6 6.2 6 11a6 6 0 0 1-12 0c0-4.8 6-11 6-11Z" /><path d="M9 16c.5 1.2 1.5 1.8 3 1.8" /></svg>;
  if (type === 'medication') return <svg {...shared}><path d="m7 4 13 13a4.2 4.2 0 0 1-6 6L1 10a4.2 4.2 0 0 1 6-6Z" /><path d="m5 8 6 6" /></svg>;
  if (type === 'medical-id') return <svg {...shared}><path d="M7 3h10v18H7z" /><path d="M9 7h6M9 11h6M9 15h3" /><path d="M9 3V2h6v1" /></svg>;
  if (type === 'genotype') return <svg {...shared}><circle cx="7" cy="7" r="2" /><circle cx="17" cy="17" r="2" /><path d="M9 7h6a2 2 0 0 1 2 2v6M15 17H9a2 2 0 0 1-2-2V9" /></svg>;
  return <svg {...shared}><path d="M5 4h14v16H5z" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>;
}

function WarriorHome({ user, onVerified }: { user: UserData; onVerified: () => void }) {
  return (
    <div>
      <DashboardTopBar user={user} />

      <section className="dashboard-care-start" aria-labelledby="care-start-title">
        <div>
          <p className="dashboard-eyebrow">Today&apos;s care check-in</p>
          <h2 id="care-start-title">Start with how you feel</h2>
          <p>Record pain first, then add symptoms or hydration when you are ready.</p>
        </div>
        <Link href="/dashboard/log?tab=crisis" className="sc-btn sc-btn--primary dashboard-primary-action">Log pain or crisis</Link>
      </section>

      <EmailVerificationBlock user={user} onVerified={onVerified} />

      <section className="dashboard-quick-actions" aria-labelledby="quick-actions-title">
        <h2 id="quick-actions-title" className="dashboard-section-heading">Quick actions</h2>
        <div className="dashboard-action-grid">
           <Link href="/dashboard/log?tab=symptom" className="dashboard-action-card dashboard-action-card--symptom"><span className="dashboard-card-icon"><CareToolIcon type="symptom" /></span><strong>Log symptom</strong><span>Capture what feels different.</span></Link>
           <Link href="/dashboard/log?tab=hydration" className="dashboard-action-card dashboard-action-card--hydration"><span className="dashboard-card-icon"><CareToolIcon type="hydration" /></span><strong>Log hydration</strong><span>Record water or fluids.</span></Link>
        </div>
      </section>

      <section className="dashboard-tools" aria-labelledby="tools-title">
        <h2 id="tools-title" className="dashboard-section-heading">Care tools</h2>
        <div className="dashboard-tools-grid">
           <Link href="/dashboard/medications" className="dashboard-tool-card dashboard-tool-card--medication"><span className="dashboard-card-icon"><CareToolIcon type="medication" /></span><strong>Today&apos;s medication</strong><span>View your schedule and recorded activity.</span></Link>
           <Link href="/emergency/medical-id" className="dashboard-tool-card dashboard-tool-card--medical-id"><span className="dashboard-card-icon"><CareToolIcon type="medical-id" /></span><strong>Emergency Medical ID</strong><span>Keep critical information ready.</span></Link>
           <Link href="/dashboard/genotype" className="dashboard-tool-card dashboard-tool-card--genotype"><span className="dashboard-card-icon"><CareToolIcon type="genotype" /></span><strong>Genotype calculator</strong><span>Educational information only.</span></Link>
        </div>
      </section>
    </div>
  );
}

function CaregiverHome({ user, onVerified }: { user: UserData; onVerified: () => void }) {
  return (
    <div>
      <DashboardTopBar user={user} />

      <EmailVerificationBlock user={user} onVerified={onVerified} />

      <div className="status-banner status-banner--info" style={{ marginTop: 'var(--spacing-collection-large-spacing)' }}>
        Caregiver accounts support a linked warrior&apos;s care. Linked-warrior access requires an
        active caregiver link, and every access is audit-logged.
      </div>

      <div className="sc-card" style={{ marginTop: 'var(--spacing-collection-large-spacing)' }}>
        <h2 className="sc-card-title">Linked Warriors</h2>
        <p className="text-body" style={{ color: 'var(--color-roles-on-surface-variant)' }}>
          You&apos;re not linked to any warriors yet. Ask a warrior to invite you so you can help
          review logs and manage their care.
        </p>
      </div>
    </div>
  );
}

function ProviderHome({ user, onVerified }: { user: UserData; onVerified: () => void }) {
  return (
    <div>
      <DashboardTopBar user={user} />

      <EmailVerificationBlock user={user} onVerified={onVerified} />

      <div className="status-banner status-banner--info" style={{ marginTop: 'var(--spacing-collection-large-spacing)' }}>
        Provider accounts have read-only access to consented warriors&apos; dashboards. You cannot log
        or edit health data.
      </div>

      <div className="sc-card" style={{ marginTop: 'var(--spacing-collection-large-spacing)' }}>
        <h2 className="sc-card-title">Warrior Trends</h2>
        <p className="text-body" style={{ color: 'var(--color-roles-on-surface-variant)' }}>
          No active consent grants yet. When a warrior grants you access, their health trends will
          appear here.
        </p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [user, setUser] = useState<UserData | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retryAttempt, setRetryAttempt] = useState(0);

  useEffect(() => {
    let isMounted = true;
    fetch('/api/auth/me')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load account');
        return res.json();
      })
      .then((data) => {
        if (isMounted && data) {
          setUser(data);
          setActiveUserId(data.id);
          setLoadState('ready');
        } else if (isMounted) {
          setLoadState('error');
        }
      })
      .catch((err) => {
        if (isMounted) setLoadState('error');
        console.error('Failed to fetch user in dashboard:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [retryAttempt]);

  const retryLoad = () => {
    setLoadState('loading');
    setRetryAttempt((attempt) => attempt + 1);
  };

  const onVerified = () => setUser((prev) => (prev ? { ...prev, emailVerified: true } : prev));

  const content = (() => {
    if (loadState === 'loading') {
      return (
        <div className="dashboard-state" role="status" aria-live="polite" aria-busy="true">
          <h1 className="dashboard-state-title">Loading your care space</h1>
          <p className="dashboard-state-copy">Your account details are being checked securely.</p>
        </div>
      );
    }

    if (loadState === 'error') {
      return (
        <div className="dashboard-state" role="alert">
          <h1 className="dashboard-state-title">We couldn&apos;t load your care space</h1>
          <p className="dashboard-state-copy">Check your connection and try again. Your offline records remain on this device.</p>
          <button type="button" className="sc-btn sc-btn--primary" onClick={retryLoad}>Try again</button>
        </div>
      );
    }

    if (!user) {
      return (
        <div>
          <h1 className="text-headline" style={{ color: 'var(--color-roles-primary)' }}>
            Welcome back
          </h1>
        </div>
      );
    }

    if (user.role === 'CAREGIVER') {
      return <CaregiverHome user={user} onVerified={onVerified} />;
    }

    if (user.role === 'PROVIDER') {
      return <ProviderHome user={user} onVerified={onVerified} />;
    }

    return <WarriorHome user={user} onVerified={onVerified} />;
  })();

  return (
    <>
      <CelebrationConfetti />
      {content}
    </>
  );
}
