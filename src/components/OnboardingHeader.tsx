'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearLocalMedicalId } from '@/lib/offline/medicalId';
import { setActiveUserId } from '@/lib/offline/healthLogs';
import { logoutWithCsrf } from '@/lib/auth/client-csrf';

/**
 * Clean top bar header for onboarding screens: shows brand title and sign out option.
 * Step-specific navigation (Next, Back, Skip) is managed within the card UI hierarchy.
 */
export default function OnboardingHeader() {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setLogoutError(null);
    try {
      await logoutWithCsrf();
      setActiveUserId(null);
      const clearRes = await clearLocalMedicalId();
      if (!clearRes.success) console.error('Failed to clear offline medical ID cache on logout:', clearRes.error);
      router.push('/auth?mode=login');
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Sign out failed. Please try again.');
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <nav className="onboarding-header" aria-label="Onboarding header options">
      <div style={{ color: 'var(--color-roles-on-primary)', fontWeight: 700, fontSize: '1.1rem', letterSpacing: '0.02em' }}>
         SickleCare+
      </div>
      <button
        type="button"
        onClick={handleSignOut}
        disabled={isSigningOut}
        className="onboarding-header-btn"
      >
        {isSigningOut ? 'Signing out...' : 'Sign out'}
      </button>
      {logoutError && <div role="alert" aria-live="assertive">{logoutError} Try again.</div>}
    </nav>
  );
}
