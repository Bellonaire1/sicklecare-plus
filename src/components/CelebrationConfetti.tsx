'use client';

import { useEffect, useState } from 'react';

// Preserve the one-time onboarding acknowledgement without animation or overlays.
export default function AccountReadyNotice() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let current = true;
    try {
      if (localStorage.getItem('sc_show_celebration') === 'true') {
        localStorage.removeItem('sc_show_celebration');
        queueMicrotask(() => { if (current) setVisible(true); });
      }
    } catch {
      // Optional acknowledgement; unavailable storage must not block the dashboard.
    }
    return () => { current = false; };
  }, []);
  if (!visible) return null;
  return (
    <div className="dashboard-account-ready" role="status">
      <span>Your account has been created.</span>
      <button type="button" className="sc-btn sc-btn--outline" onClick={() => setVisible(false)}>Dismiss</button>
    </div>
  );
}
