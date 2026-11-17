'use client';

import { useEffect } from 'react';

export default function ServiceWorkerRegister(): null {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.serviceWorker) {
      return;
    }

    // Register service worker after window load to avoid competing for initial bandwidth
    const handleLoad = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
          registration.addEventListener('updatefound', () => {
            const installing = registration.installing;
            if (installing) {
              installing.addEventListener('statechange', () => {
                if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                  // A new version of the service worker is installed
                  // Do not disrupt the current session; it will activate upon next reload
                }
              });
            }
          });
        })
        .catch((err) => {
          // Gracefully ignore registration failure in environments where SW is disabled
          if (process.env.NODE_ENV !== 'production') {
            console.warn('[PWA] Service worker registration failed:', err);
          }
        });
    };

    if (document.readyState === 'complete') {
      handleLoad();
    } else {
      window.addEventListener('load', handleLoad);
      return () => {
        window.removeEventListener('load', handleLoad);
      };
    }
  }, []);

  return null;
}
