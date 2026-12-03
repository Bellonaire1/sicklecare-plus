import { redirect } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import SosButton from '@/components/SosButton';
import BottomNav from '@/components/BottomNav';
import Avatar from '@/components/Avatar';
import SyncManager from '@/components/SyncManager';
import './dashboard.css';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect('/auth?mode=login');
  }
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } });
  const profileName = user?.name || session.role.toLowerCase();

  return (
    <div className="dashboard-container">
      <header className="dashboard-header">
        <Link href="/dashboard" className="dashboard-brand-link" aria-label="Go to dashboard home">
          <Image src="/icon.svg" alt="" width={28} height={28} />
          <span>SickleCare+</span>
        </Link>
        <Link href="/dashboard/profile" className="dashboard-profile-link" aria-label="Profile and settings">
          <Avatar name={profileName} size={40} />
        </Link>
      </header>

      <main className="dashboard-content">
        {children}
      </main>

      <div className="dashboard-bottom-dock">
        <BottomNav role={session.role} />
        {session.role === 'WARRIOR' && <SosButton verifiedUserId={session.userId} />}
      </div>
      <SyncManager />
    </div>
  );
}
