'use client';

import { useEffect } from 'react';
import { startBackgroundSync } from '@/lib/offline/sync';

/**
 * Invisible component that starts the background offline-sync engine for the
 * lifetime of the authed dashboard. Returns null so it renders nothing.
 */
export default function SyncManager() {
  useEffect(() => startBackgroundSync(), []);
  return null;
}
