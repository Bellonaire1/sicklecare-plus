'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavItem {
  href: string;
  label: string;
}

const NAV_ITEMS: Record<string, NavItem[]> = {
  WARRIOR: [
    { href: '/dashboard', label: 'Home' },
    { href: '/dashboard/medications', label: 'Meds' },
    { href: '/dashboard/log', label: 'Log' },
    { href: '/dashboard/chat', label: 'AI Chat' },
    { href: '/dashboard/profile', label: 'Profile' },
  ],
  CAREGIVER: [
    { href: '/dashboard', label: 'Home' },
    { href: '/dashboard/chat', label: 'AI Chat' },
    { href: '/dashboard/profile', label: 'Profile' },
  ],
  PROVIDER: [
    { href: '/dashboard', label: 'Home' },
    { href: '/dashboard/chat', label: 'AI Chat' },
    { href: '/dashboard/profile', label: 'Profile' },
  ],
};

export default function BottomNav({ role }: { role: string }) {
  const pathname = usePathname();
  const items = NAV_ITEMS[role] ?? NAV_ITEMS.WARRIOR;

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {items.map((item) => {
        // Special case for the root dashboard path so it doesn't match everything
        const active = item.href === '/dashboard' 
          ? pathname === '/dashboard'
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-item${active ? ' nav-item--active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
