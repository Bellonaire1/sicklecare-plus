// Sickle Care+ Service Worker (Prompt 03J.2 - Final Offline Reliability Fix)
// STRICT PRIVACY & SECURITY BOUNDARIES:
// 1. NEVER cache authenticated HTML, API responses, cookies, auth headers, medical ID payloads, or health logs.
// 2. Only cache deliberately approved public static assets.
// 3. Cold-start offline navigation serves a genuinely self-contained standalone HTML fallback with inline styles.
//    It does NOT depend on Next.js JS/CSS chunks or external framework assets.
// 4. Cache cleanup MUST NEVER touch IndexedDB, syncQueue, or offline medical ID stores.
// 5. Responses are validated before caching (status 200, basic type, not redirected, no Set-Cookie).
// 6. Asynchronous cache updates use event.waitUntil and handle errors to prevent unhandled promise rejections.

const CACHE_VERSION = 'v1';
const CACHE_NAME = `sickle-care-static-${CACHE_VERSION}`;

// Explicit allowlist of exact static public resources that may be cached
const EXACT_ALLOWLIST = new Set([
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/manifest.webmanifest',
]);

// Rule for Next.js immutable static build assets (e.g. hashed JS/CSS chunks needed by the public shell)
function isAllowedStaticAsset(pathname) {
  // 1. Check exact public assets
  if (EXACT_ALLOWLIST.has(pathname)) {
    return true;
  }
  // 2. Check Next.js immutable static chunks (only under /_next/static/)
  if (pathname.startsWith('/_next/static/')) {
    return true;
  }
  return false;
}

// Strict response validation before writing to CacheStorage
function isSafeToCache(response) {
  if (!response) return false;
  // Must be a successful 200 response
  if (response.status !== 200) return false;
  // Must be a basic first-party response (not opaque, not error)
  if (response.type !== 'basic') return false;
  // Must NOT be a redirected response (e.g. server redirecting to /auth?mode=login)
  if (response.redirected) return false;
  // Must NOT set cookies
  if (response.headers && response.headers.has('set-cookie')) return false;
  // Must NOT be explicitly private or uncacheable
  if (response.headers && response.headers.has('cache-control')) {
    const cc = (response.headers.get('cache-control') || '').toLowerCase();
    if (cc.includes('no-store') || cc.includes('private')) {
      return false;
    }
  }
  return true;
}

// Install: precache static public assets safely
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        for (const asset of EXACT_ALLOWLIST) {
          try {
            const res = await fetch(asset, { cache: 'no-cache' });
            if (isSafeToCache(res)) {
              await cache.put(asset, res);
            }
          } catch {
            // Ignore asset fetch failure during install
          }
        }
      })
      .then(() => self.skipWaiting())
  );
});

// Activate: purge older versions of service worker CacheStorage ONLY.
// Must NEVER touch IndexedDB, syncQueue, or offline health records.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => name.startsWith('sickle-care-static-') && name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Self-contained standalone HTML fallback for cold-start offline navigation.
// Does NOT rely on Next.js runtime, CSS chunks, JS bundles, or external fonts.
const STANDALONE_FALLBACK_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Offline | Sickle Care+</title>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #fcfcfc;
      color: #191a1a;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.5rem 1rem;
    }
    .card {
      background: #ffffff;
      border: 1px solid #e3e8e8;
      border-radius: 16px;
      padding: 2rem 1.5rem;
      max-width: 480px;
      width: 100%;
      text-align: center;
      box-shadow: 0 4px 16px rgba(0,0,0,0.06);
    }
    .icon { font-size: 3rem; margin-bottom: 0.75rem; }
    h1 { font-size: 1.5rem; font-weight: 700; color: #191a1a; margin-bottom: 0.5rem; }
    .desc { font-size: 0.9375rem; color: #445355; line-height: 1.5; margin-bottom: 1.5rem; }
    .features { text-align: left; margin-bottom: 1.5rem; display: flex; flex-direction: column; gap: 0.75rem; }
    .feature-item {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 0.75rem;
      border-radius: 8px;
      background: #f7f9f9;
      border: 1px solid #e3e8e8;
    }
    .feature-icon { font-size: 1.25rem; flex-shrink: 0; }
    .feature-title { font-size: 0.875rem; font-weight: 600; color: #191a1a; display: block; margin-bottom: 0.125rem; }
    .feature-text { font-size: 0.8125rem; color: #5b6f71; line-height: 1.4; display: block; }
    .actions { display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 1.25rem; }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 48px;
      padding: 0.75rem 1.5rem;
      border-radius: 8px;
      font-size: 1rem;
      font-weight: 600;
      cursor: pointer;
      border: none;
      text-decoration: none;
      transition: background-color 0.15s ease;
    }
    .btn-primary { background-color: #004D40; color: #ffffff; }
    .btn-primary:hover { background-color: #00382e; }
    .btn-outline { background-color: transparent; color: #004D40; border: 1.5px solid #004D40; }
    .btn-outline:hover { background-color: rgba(0,77,64,0.06); }
    .disclaimer { font-size: 0.75rem; color: #707979; line-height: 1.4; }
  </style>
</head>
<body>
  <main class="card" role="main" aria-label="Offline Mode">
    <div class="icon" aria-hidden="true">📵</div>
    <h1>You're Currently Offline</h1>
    <p class="desc">Sickle Care+ detected no internet connection. To protect your data and privacy, new screens cannot be opened until your connection is restored.</p>
    <div class="features" aria-label="Offline Feature Availability">
      <div class="feature-item">
        <span class="feature-icon" aria-hidden="true">📝</span>
        <div>
          <span class="feature-title">Health Logging (Open Tabs Only)</span>
          <span class="feature-text">If you already have your Dashboard or Log screen open in an active tab, you can continue recording entries offline to your local queue. New screens cannot be opened while disconnected.</span>
        </div>
      </div>
      <div class="feature-item">
        <span class="feature-icon" aria-hidden="true">🔒</span>
        <div>
          <span class="feature-title">Emergency Medical ID (Identity-Locked)</span>
          <span class="feature-text">To protect sensitive medical records, your Emergency Medical ID remains locked on cold offline start. It is only visible if your identity was already verified in this session before losing connectivity.</span>
        </div>
      </div>
      <div class="feature-item">
        <span class="feature-icon" aria-hidden="true">🌐</span>
        <div>
          <span class="feature-title">Cloud Features (Online Only)</span>
          <span class="feature-text">AI education, doctor reports, care team sync, and emergency caregiver notifications require an active connection.</span>
        </div>
      </div>
    </div>
    <div class="actions">
      <button type="button" class="btn btn-primary" onclick="window.location.reload()">Retry Connection</button>
      <button type="button" class="btn btn-outline" onclick="if(window.history.length>1){window.history.back();}else{window.location.reload();}">Return to Previous Screen</button>
    </div>
    <p class="disclaimer">Notice: Emergency Medical ID is not accessible from a locked phone. Sickle Care+ does not provide automatic emergency dispatch or ambulance services.</p>
  </main>
</body>
</html>`;

// Fetch: enforce strict privacy, security, and offline reliability boundaries
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Only handle HTTP/HTTPS GET requests
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  // Ignore cross-origin requests
  if (url.origin !== self.location.origin) {
    return;
  }

  // 1. Navigation requests (HTML documents)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => {
        // When offline, serve the genuinely self-contained standalone fallback response.
        // It does not depend on external Next.js CSS or JS chunks, loads reliably on cold-start,
        // and includes working inline retry actions while keeping Emergency Medical ID locked.
        return new Response(STANDALONE_FALLBACK_HTML, {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      })
    );
    return;
  }

  // 2. Explicit Allowlist Check: ONLY allowed public static assets may be cached or served from cache
  if (!isAllowedStaticAsset(url.pathname)) {
    // Pure network pass-through, zero caching for all APIs, dynamic pages, and authenticated routes
    return;
  }

  // 3. For allowed public static assets: cache-first with safe network revalidation
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        // Safe background revalidation for fresh static assets when online
        const revalidatePromise = fetch(request)
          .then(async (networkResponse) => {
            if (isSafeToCache(networkResponse)) {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(request, networkResponse);
            }
          })
          .catch(() => {
            // Safe to ignore network or write failure during background revalidation
          });

        if (event.waitUntil) {
          event.waitUntil(revalidatePromise);
        }

        return cachedResponse;
      }

      // If not in cache, fetch and safely cache
      return fetch(request).then((networkResponse) => {
        if (isSafeToCache(networkResponse)) {
          const clone = networkResponse.clone();
          const cacheWritePromise = caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, clone))
            .catch(() => {
              // Safe to ignore cache write errors (e.g. storage quota exceeded)
            });

          if (event.waitUntil) {
            event.waitUntil(cacheWritePromise);
          }
        }
        return networkResponse;
      });
    })
  );
});
