'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ButtonSpinner from '@/components/ButtonSpinner';
import '../screens.css';

interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relation: string;
}

interface MedicalIdData {
  bloodType?: string | null;
  allergies?: string | null;
  baselineHb?: number | null;
  physicianName?: string | null;
  physicianPhone?: string | null;
}

interface MeResponse {
  id: string;
  email: string;
  name: string;
  role: string;
  emailVerified: boolean;
  medicalId?: MedicalIdData | null;
  emergencyContacts?: EmergencyContact[];
}

function roleLabel(role: string): string {
  if (role === 'WARRIOR') return 'Warrior (Patient)';
  if (role === 'CAREGIVER') return 'Caregiver';
  if (role === 'PROVIDER') return 'Healthcare Provider';
  return role;
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<MeResponse | null>(null);
  const [notice, setNotice] = useState<{ kind: string; text: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isErasing, setIsErasing] = useState(false);

  useEffect(() => {
    fetch('/api/users/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) {
          router.push('/auth?mode=login');
          return;
        }
        setProfile(data);
      })
      .catch(() => router.push('/auth?mode=login'));
  }, [router]);

  const showNotice = (kind: string, text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 6000);
  };

  const handleExport = async () => {
    setIsExporting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/users/me/export');
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sickle-care-plus-export-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      showNotice('success', 'Your data export has been downloaded.');
    } catch {
      showNotice('error', 'Could not export your data right now. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleErase = async () => {
    const confirmed = window.confirm(
      'This will permanently erase your account and ALL of your health data. This cannot be undone. Continue?'
    );
    if (!confirmed) return;

    setIsErasing(true);
    setNotice(null);
    try {
      const res = await fetch('/api/users/me', { method: 'DELETE' });
      if (res.ok) {
        router.push('/auth?mode=register');
      } else {
        const data = await res.json();
        showNotice('error', data.message || 'Could not erase your account. Please try again.');
      }
    } catch {
      showNotice('error', 'Network error. Please try again.');
    } finally {
      setIsErasing(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.push('/auth?mode=login');
  };

  if (!profile) return null;

  const isWarrior = profile.role === 'WARRIOR';

  return (
    <div>
      <div className="screen-header">
        <h1 className="screen-title">Profile</h1>
        <p className="screen-subtitle">Your account, emergency information, and data controls.</p>
      </div>

      {notice && <div className={`status-banner status-banner--${notice.kind}`}>{notice.text}</div>}

      <div className="sc-card">
        <h2 className="sc-card-title">Account</h2>
        <div className="profile-row">
          <span className="profile-row-label">Name</span>
          <span className="profile-row-value">{profile.name}</span>
        </div>
        <div className="profile-row">
          <span className="profile-row-label">Email</span>
          <span className="profile-row-value">{profile.email}</span>
        </div>
        <div className="profile-row">
          <span className="profile-row-label">Role</span>
          <span className="profile-row-value">{roleLabel(profile.role)}</span>
        </div>
        <div className="profile-row">
          <span className="profile-row-label">Email verified</span>
          <span className="profile-row-value">{profile.emailVerified ? 'Yes' : 'No'}</span>
        </div>
      </div>

      {isWarrior && (
        <>
          <h2 className="profile-section-title">Emergency Medical ID</h2>
          <div className="medical-id-card">
            {profile.medicalId ? (
              <>
                <div className="profile-row">
                  <span className="profile-row-label">Blood type</span>
                  <span className="profile-row-value">{profile.medicalId.bloodType || '—'}</span>
                </div>
                <div className="profile-row">
                  <span className="profile-row-label">Allergies</span>
                  <span className="profile-row-value">{profile.medicalId.allergies || '—'}</span>
                </div>
                <div className="profile-row">
                  <span className="profile-row-label">Baseline Hb (g/dL)</span>
                  <span className="profile-row-value">{profile.medicalId.baselineHb ?? '—'}</span>
                </div>
                <div className="profile-row">
                  <span className="profile-row-label">Physician</span>
                  <span className="profile-row-value">
                    {profile.medicalId.physicianName || '—'}
                    {profile.medicalId.physicianPhone ? ` (${profile.medicalId.physicianPhone})` : ''}
                  </span>
                </div>
              </>
            ) : (
              <p className="medical-id-missing">
                You have not set up an Emergency Medical ID yet. First responders can use it during an emergency, even offline.
              </p>
            )}
          </div>

          <h2 className="profile-section-title">Emergency Contacts</h2>
          <div className="sc-card">
            {profile.emergencyContacts && profile.emergencyContacts.length > 0 ? (
              profile.emergencyContacts.map((contact) => (
                <div className="profile-row" key={contact.id}>
                  <span className="profile-row-label">{contact.name} — {contact.relation}</span>
                  <span className="profile-row-value">{contact.phone}</span>
                </div>
              ))
            ) : (
              <p className="medical-id-missing">No emergency contacts saved yet.</p>
            )}
          </div>
        </>
      )}

      <h2 className="profile-section-title">Data &amp; Privacy</h2>
      <div className="sc-card">
        <p className="screen-subtitle" style={{ marginBottom: 'var(--spacing-collection-medium-spacing)' }}>
          You own your data. Export a copy anytime, or erase your account and all associated records.
        </p>
        <div className="profile-actions">
          <button type="button" className="sc-btn sc-btn--outline profile-action-btn" onClick={handleExport} disabled={isExporting}>
            {isExporting && <ButtonSpinner />}
            {isExporting ? 'Preparing export…' : 'Export My Data'}
          </button>
          <button type="button" className="sc-btn sc-btn--outline profile-action-btn profile-action-btn--danger" onClick={handleErase} disabled={isErasing}>
            {isErasing && <ButtonSpinner />}
            {isErasing ? 'Erasing…' : 'Erase My Account'}
          </button>
          <button type="button" className="sc-btn sc-btn--outline profile-action-btn" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
