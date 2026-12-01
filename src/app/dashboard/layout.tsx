import { redirect } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { getSession } from '@/lib/auth/session';
import SosButton from '@/components/SosButton';
import BottomNav from '@/components/BottomNav';
import SyncManager from '@/components/SyncManager';
import './dashboard.css';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect('/auth?mode=login');
  }

  return (
    <div className="dashboard-container">
      <header className="dashboard-header">
        <Link href="/dashboard" className="dashboard-brand-link" aria-label="Go to dashboard home">
          <Image src="/icon.svg" alt="" width={28} height={28} />
          <span>SickleCare+</span>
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
