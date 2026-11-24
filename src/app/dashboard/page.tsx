'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EmailVerificationCard } from '@/components/EmailVerificationCard';
import CelebrationConfetti from '@/components/CelebrationConfetti';
import Avatar from '@/components/Avatar';
import { clearLocalMedicalId } from '@/lib/offline/medicalId';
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

  if (user.emailVerified === false && !dismissed) {
    return (
      <div style={{ marginTop: 'var(--spacing-collection-large-spacing)' }}>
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
      </div>
    );
  }
  return null;
}

function DashboardTopBar({ user }: { user: UserData }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleSignOut = async () => {
    try {
      setActiveUserId(null);
      const clearRes = await clearLocalMedicalId(user?.id);
      if (!clearRes.success) {
        console.error('Failed to clear offline medical ID cache on logout:', clearRes.error);
      }
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      router.push('/auth');
    }
  };

  return (
    <div style={{
      display: 'flex',
      justifyContent: 'flex-end',
      alignItems: 'center',
      paddingBottom: 'var(--spacing-collection-large-spacing)',
      borderBottom: '1px solid var(--color-roles-surface-variant)',
      marginBottom: 'var(--spacing-collection-large-spacing)'
    }}>
      <div ref={menuRef} style={{ position: 'relative' }}>
        <button
          type="button"
          className="account-menu-trigger"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={`Open account menu for ${user.name || greetingName(user)}`}
        >
          <Avatar name={user.name || greetingName(user)} size={40} />
        </button>

        {menuOpen && (
          <div className="account-menu">
            <Link
              href="/dashboard/profile"
              className="account-menu-item"
              onClick={() => setMenuOpen(false)}
            >
              My Profile
            </Link>
            <span className="account-menu-item account-menu-item--disabled" aria-disabled="true">
              <span>Billing</span>
              <span className="account-menu-hint">Coming soon</span>
            </span>
            <span className="account-menu-item account-menu-item--disabled" aria-disabled="true">
              <span>Settings</span>
              <span className="account-menu-hint">Coming soon</span>
            </span>
            <div className="account-menu-divider" role="separator" />
            <button
              type="button"
              className="account-menu-item account-menu-item--destructive"
              onClick={handleSignOut}
            >
              Sign Out
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function WarriorHome({ user, onVerified }: { user: UserData; onVerified: () => void }) {
  return (
    <div>
      <DashboardTopBar user={user} />

      <h1 className="text-headline" style={{ color: 'var(--color-roles-primary)' }}>
        Welcome back
      </h1>

      <EmailVerificationBlock user={user} onVerified={onVerified} />

      {/* Summary Cards Row */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
        gap: 'var(--spacing-collection-medium-spacing)',
        marginTop: 'var(--spacing-collection-large-spacing)'
      }}>
        <div className="sc-card" style={{ padding: 'var(--spacing-collection-medium-spacing)' }}>
          <h3 style={{ fontSize: 'var(--typography-label-small-fontsize)', textTransform: 'uppercase', color: 'var(--color-roles-on-surface-variant)', margin: '0 0 8px 0' }}>Logs This Month</h3>
          <div style={{ fontSize: 'var(--typography-headline-medium-fontsize)', fontWeight: 600, color: 'var(--color-roles-on-surface)' }}>0 <span style={{ fontSize: 'var(--typography-body-medium-fontsize)', color: 'var(--color-roles-on-surface-variant)', fontWeight: 400 }}>/ 30</span></div>
        </div>
        <div className="sc-card" style={{ padding: 'var(--spacing-collection-medium-spacing)' }}>
          <h3 style={{ fontSize: 'var(--typography-label-small-fontsize)', textTransform: 'uppercase', color: 'var(--color-roles-on-surface-variant)', margin: '0 0 8px 0' }}>Hydration Streak</h3>
          <div style={{ fontSize: 'var(--typography-headline-medium-fontsize)', fontWeight: 600, color: 'var(--color-roles-on-surface)' }}>0 <span style={{ fontSize: 'var(--typography-body-medium-fontsize)', color: 'var(--color-roles-on-surface-variant)', fontWeight: 400 }}>days</span></div>
        </div>
        <div className="sc-card" style={{ padding: 'var(--spacing-collection-medium-spacing)' }}>
          <h3 style={{ fontSize: 'var(--typography-label-small-fontsize)', textTransform: 'uppercase', color: 'var(--color-roles-on-surface-variant)', margin: '0 0 8px 0' }}>Tools</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
            <Link href="/dashboard/medications" style={{ color: 'var(--color-roles-primary)', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              Medications & Reminders &rarr;
            </Link>
            <Link href="/dashboard/genotype" style={{ color: 'var(--color-roles-primary)', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              Genotype Calculator &rarr;
            </Link>
            <Link href="/emergency/medical-id" style={{ color: 'var(--color-roles-primary)', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              Emergency Medical ID &rarr;
            </Link>
          </div>
        </div>
      </div>

      {/* Empty State */}
      <div className="sc-card" style={{ 
        marginTop: 'var(--spacing-collection-large-spacing)', 
        padding: 'var(--spacing-collection-very-large-spacing)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: 'var(--spacing-collection-medium-spacing)'
      }}>
        <div style={{ fontSize: '48px' }} aria-hidden="true">📝</div>
        <div>
          <h2 style={{ margin: '0 0 4px 0', fontSize: 'var(--typography-title-medium-fontsize)' }}>No health logs yet</h2>
          <p style={{ margin: 0, color: 'var(--color-roles-on-surface-variant)' }}>Log your pain, symptoms, and hydration to see AI-driven trends.</p>
        </div>
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 'var(--spacing-collection-medium-spacing)',
          marginTop: 'var(--spacing-collection-small-spacing)',
          justifyContent: 'center',
        }}>
          <Link href="/dashboard/log?tab=hydration" className="sc-btn sc-btn--primary" style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            Log Hydration
          </Link>
          <Link href="/dashboard/log?tab=symptom" className="sc-btn sc-btn--outline" style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            Log Symptom
          </Link>
        </div>
      </div>
    </div>
  );
}

function CaregiverHome({ user, onVerified }: { user: UserData; onVerified: () => void }) {
  return (
    <div>
      <DashboardTopBar user={user} />

      <h1 className="text-headline" style={{ color: 'var(--color-roles-primary)' }}>
        Welcome back
      </h1>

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

      <h1 className="text-headline" style={{ color: 'var(--color-roles-primary)' }}>
        Welcome back
      </h1>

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

  useEffect(() => {
    let isMounted = true;
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isMounted && data) {
          setUser(data);
          setActiveUserId(data.id);
        }
      })
      .catch((err) => console.error('Failed to fetch user in dashboard:', err));

    return () => {
      isMounted = false;
    };
  }, []);

  const onVerified = () => setUser((prev) => (prev ? { ...prev, emailVerified: true } : prev));

  const content = (() => {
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
