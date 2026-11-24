'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type NavIconType = 'home' | 'meds' | 'log' | 'chat' | 'profile';

export interface NavItem {
  href: string;
  label: string;
  icon: NavIconType;
}

export const NAV_ITEMS: Record<string, NavItem[]> = {
  WARRIOR: [
    { href: '/dashboard', label: 'Home', icon: 'home' },
    { href: '/dashboard/medications', label: 'Meds', icon: 'meds' },
    { href: '/dashboard/log', label: 'Log', icon: 'log' },
    { href: '/dashboard/chat', label: 'AI Chat', icon: 'chat' },
    { href: '/dashboard/profile', label: 'Profile', icon: 'profile' },
  ],
  CAREGIVER: [
    { href: '/dashboard', label: 'Home', icon: 'home' },
    { href: '/dashboard/chat', label: 'AI Chat', icon: 'chat' },
    { href: '/dashboard/profile', label: 'Profile', icon: 'profile' },
  ],
  PROVIDER: [
    { href: '/dashboard', label: 'Home', icon: 'home' },
    { href: '/dashboard/chat', label: 'AI Chat', icon: 'chat' },
    { href: '/dashboard/profile', label: 'Profile', icon: 'profile' },
  ],
};

function HomeIcon({ active }: { active: boolean }): React.JSX.Element {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? '2.25' : '1.75'}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="nav-item-icon"
    >
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
      <path d="M10 21v-5a2 2 0 0 1 4 0v5" />
    </svg>
  );
}

function MedsIcon({ active }: { active: boolean }): React.JSX.Element {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? '2.25' : '1.75'}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="nav-item-icon"
    >
      <path d="m10.5 4.5 9 9a4.95 4.95 0 1 1-7 7l-9-9a4.95 4.95 0 0 1 7-7Z" />
      <path d="m8.5 10.5 5 5" />
    </svg>
  );
}

function LogIcon({ active }: { active: boolean }): React.JSX.Element {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? '2.25' : '1.75'}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="nav-item-icon"
    >
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M9 12h6" />
      <path d="M9 16h6" />
    </svg>
  );
}

function ChatIcon({ active }: { active: boolean }): React.JSX.Element {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? '2.25' : '1.75'}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="nav-item-icon"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      <path d="M8 10h.01" strokeWidth="2.5" />
      <path d="M12 10h.01" strokeWidth="2.5" />
      <path d="M16 10h.01" strokeWidth="2.5" />
    </svg>
  );
}

function ProfileIcon({ active }: { active: boolean }): React.JSX.Element {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={active ? '2.25' : '1.75'}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="nav-item-icon"
    >
      <circle cx="12" cy="7" r="4" />
      <path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" />
    </svg>
  );
}

function NavIcon({ type, active }: { type: NavIconType; active: boolean }): React.JSX.Element {
  switch (type) {
    case 'home':
      return <HomeIcon active={active} />;
    case 'meds':
      return <MedsIcon active={active} />;
    case 'log':
      return <LogIcon active={active} />;
    case 'chat':
      return <ChatIcon active={active} />;
    case 'profile':
      return <ProfileIcon active={active} />;
  }
}

export default function BottomNav({ role }: { role: string }): React.JSX.Element {
  const pathname = usePathname();
  const items = NAV_ITEMS[role] ?? NAV_ITEMS.WARRIOR;

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {items.map((item) => {
        // Special case for root dashboard path so it doesn't match every subroute
        const active = item.href === '/dashboard' 
          ? pathname === '/dashboard'
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-item${active ? ' nav-item--active' : ''}`}
            aria-current={active ? 'page' : undefined}
            aria-label={item.label}
          >
            <span className="nav-item-indicator" aria-hidden="true">
              <NavIcon type={item.icon} active={active} />
            </span>
            <span className="nav-item-label">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
