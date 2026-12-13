'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Avatar from '@/components/Avatar';
import { clearLocalMedicalId } from '@/lib/offline/medicalId';
import { setActiveUserId } from '@/lib/offline/healthLogs';
import { logoutWithCsrf } from '@/lib/auth/client-csrf';

interface AccountMenuProps {
  userId: string;
  name: string;
}

export default function AccountMenu({ userId, name }: AccountMenuProps): React.JSX.Element {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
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

  const handleSignOut = async (): Promise<void> => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setLogoutError(null);
    try {
      await logoutWithCsrf();
      setActiveUserId(null);
      const clearRes = await clearLocalMedicalId(userId);
      if (!clearRes.success) console.error('Failed to clear offline medical ID cache on logout:', clearRes.error);
      router.push('/auth');
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Sign out failed. Please try again.');
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <div ref={menuRef} className="account-menu-wrapper">
      <button
        type="button"
        className="account-menu-trigger"
        onClick={() => setMenuOpen((previous) => !previous)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`Open account menu for ${name}`}
      >
        <Avatar name={name} size={40} />
      </button>
      {menuOpen && (
        <div className="account-menu" role="menu" aria-label="Account menu">
          {logoutError && <div role="alert" aria-live="assertive">{logoutError} Try again.</div>}
          <Link href="/dashboard/profile" className="account-menu-item" role="menuitem" onClick={() => setMenuOpen(false)}>
            My Profile
          </Link>
          <div className="account-menu-divider" role="separator" />
          <button type="button" className="account-menu-item account-menu-item--destructive" role="menuitem" onClick={handleSignOut} disabled={isSigningOut}>
            {isSigningOut ? 'Signing out...' : logoutError ? 'Try again' : 'Sign Out'}
          </button>
        </div>
      )}
    </div>
  );
}
