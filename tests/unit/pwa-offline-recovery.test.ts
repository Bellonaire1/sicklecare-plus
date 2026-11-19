// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('PWA Online Recovery & Service Worker Behavior Tests (Prompt 03U — Requirements A through H)', () => {
  const swPath = path.join(process.cwd(), 'public', 'sw.js');
  const swSource = fs.readFileSync(swPath, 'utf-8');

  // Helper to extract the embedded script from STANDALONE_FALLBACK_HTML
  function extractFallbackScript(): string {
    const scriptMatch = swSource.match(/<script>([\s\S]*?)<\/script>/);
    if (!scriptMatch) throw new Error('Could not find <script> in STANDALONE_FALLBACK_HTML');
    return scriptMatch[1];
  }

  // Helper to simulate the service worker environment
  interface SwEnvironment {
    listeners: Record<string, ((event: any) => void)[]>;
    caches: {
      open: ReturnType<typeof vi.fn>;
      match: ReturnType<typeof vi.fn>;
      keys: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    cacheStorageMock: Record<string, any>;
  }

  function setupSwEnvironment(): SwEnvironment {
    const listeners: Record<string, ((event: any) => void)[]> = {};
    const cacheStorageMock: Record<string, any> = {};

    const caches = {
      open: vi.fn().mockImplementation(async (name: string) => {
        if (!cacheStorageMock[name]) {
          cacheStorageMock[name] = {
            put: vi.fn().mockResolvedValue(undefined),
            match: vi.fn().mockResolvedValue(undefined),
          };
        }
        return cacheStorageMock[name];
      }),
      match: vi.fn().mockResolvedValue(undefined),
      keys: vi.fn().mockResolvedValue(['sickle-care-static-v0', 'sickle-care-static-v1', 'unrelated-cache']),
      delete: vi.fn().mockResolvedValue(true),
    };

    const mockSelf: any = {
      location: { origin: 'https://sicklecare-staging.vercel.app' },
      addEventListener: vi.fn((type: string, listener: (event: any) => void) => {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(listener);
      }),
      skipWaiting: vi.fn().mockResolvedValue(undefined),
      clients: {
        claim: vi.fn().mockResolvedValue(undefined),
      },
    };

    // Execute the service worker source in the isolated mock context
    const fn = new Function('self', 'caches', swSource);
    fn(mockSelf, caches);

    return { listeners, caches, cacheStorageMock };
  }

  let capturedOnlineListeners: ((event: Event) => void)[] = [];
  const originalAddEventListener = window.addEventListener;
  const originalRemoveEventListener = window.removeEventListener;

  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
    capturedOnlineListeners = [];

    window.addEventListener = vi.fn((type: string, listener: any, options?: any) => {
      if (type === 'online') {
        capturedOnlineListeners.push(listener);
      }
      return originalAddEventListener.call(window, type, listener, options);
    });

    delete (window as any).verifyAndRecover;
    delete (window as any).handleGoBack;
  });

  afterEach(() => {
    vi.useRealTimers();
    for (const listener of capturedOnlineListeners) {
      originalRemoveEventListener.call(window, 'online', listener);
    }
    window.addEventListener = originalAddEventListener;
    window.removeEventListener = originalRemoveEventListener;
    vi.restoreAllMocks();
  });

  // TEST A: Online navigation succeeds
  it('A. Online navigation succeeds: passes through to network and returns live response without serving fallback', async () => {
    const { listeners } = setupSwEnvironment();
    const fetchListeners = listeners['fetch'];
    expect(fetchListeners).toBeDefined();
    expect(fetchListeners.length).toBeGreaterThan(0);

    const mockResponse = new Response('<html><body>Live Home</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });

    const fetchMock = vi.fn().mockResolvedValue(mockResponse);
    globalThis.fetch = fetchMock;

    let respondedWithPromise: Promise<Response> | null = null;
    const mockEvent = {
      request: {
        method: 'GET',
        mode: 'navigate',
        url: 'https://sicklecare-staging.vercel.app/',
      },
      respondWith: vi.fn((p) => {
        respondedWithPromise = p;
      }),
      waitUntil: vi.fn(),
    };

    fetchListeners[0](mockEvent);
    expect(mockEvent.respondWith).toHaveBeenCalled();

    const response = await respondedWithPromise!;
    expect(response).toBe(mockResponse);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('Live Home');
    expect(text).not.toContain("You're Currently Offline");
  });

  // TEST B: Offline navigation displays fallback
  it('B. Offline navigation displays fallback: catches network failure and serves 503 fallback with no-store headers', async () => {
    const { listeners } = setupSwEnvironment();
    const fetchListeners = listeners['fetch'];

    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch (offline)'));

    let respondedWithPromise: Promise<Response> | null = null;
    const mockEvent = {
      request: {
        method: 'GET',
        mode: 'navigate',
        url: 'https://sicklecare-staging.vercel.app/dashboard',
      },
      respondWith: vi.fn((p) => {
        respondedWithPromise = p;
      }),
      waitUntil: vi.fn(),
    };

    fetchListeners[0](mockEvent);
    expect(mockEvent.respondWith).toHaveBeenCalled();

    const response = await respondedWithPromise!;
    expect(response.status).toBe(503);
    expect(response.statusText).toBe('Service Unavailable');
    expect(response.headers.get('Content-Type')).toContain('text/html');
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(response.headers.get('Cache-Control')).toContain('no-cache');
    expect(response.headers.get('Pragma')).toBe('no-cache');

    const html = await response.text();
    expect(html).toContain("You're Currently Offline");
    expect(html).toContain('Retry Connection');
  });

  // TEST C: Retry while still offline remains safe
  it('C. Retry while still offline remains safe: probe fails, status updates, button re-enables, no reload loop', async () => {
    document.body.innerHTML = `
      <p id="status-msg" class="status-msg"></p>
      <div class="actions">
        <button type="button" id="retry-btn" class="btn btn-primary" onclick="verifyAndRecover(true)">Retry Connection</button>
        <button type="button" id="back-btn" class="btn btn-outline" onclick="handleGoBack()">Return to Previous Screen</button>
      </div>
    `;

    const replaceMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { pathname: '/dashboard', search: '', replace: replaceMock },
    });

    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Network disconnected'));

    const script = extractFallbackScript();
    new Function(script)();

    const retryBtn = document.getElementById('retry-btn') as HTMLButtonElement;
    const statusMsg = document.getElementById('status-msg') as HTMLElement;

    (window as any).verifyAndRecover(true);

    await new Promise((r) => setTimeout(r, 50));

    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/?probe='),
      expect.objectContaining({ method: 'HEAD', cache: 'no-store' })
    );

    expect(replaceMock).not.toHaveBeenCalled();
    expect(statusMsg.textContent).toContain('Unable to reach the server');
    expect(retryBtn.disabled).toBe(false);
    expect(retryBtn.textContent).toBe('Retry Connection');
  });

  // TEST D: Reconnection followed by Retry returns to the app
  it('D. Reconnection followed by Retry returns to the app: resolves target route avoiding /offline trap', async () => {
    document.body.innerHTML = `
      <p id="status-msg" class="status-msg"></p>
      <div class="actions">
        <button type="button" id="retry-btn" class="btn btn-primary" onclick="verifyAndRecover(true)">Retry Connection</button>
        <button type="button" id="back-btn" class="btn btn-outline" onclick="handleGoBack()">Return to Previous Screen</button>
      </div>
    `;

    const replaceMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { pathname: '/offline', search: '', replace: replaceMock },
    });

    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

    const script = extractFallbackScript();
    new Function(script)();

    (window as any).verifyAndRecover(true);

    await new Promise((r) => setTimeout(r, 50));

    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/?probe='),
      expect.objectContaining({ method: 'HEAD', cache: 'no-store' })
    );

    // Must navigate to '/' instead of looping on '/offline'
    expect(replaceMock).toHaveBeenCalledWith('/');
    const statusMsg = document.getElementById('status-msg') as HTMLElement;
    expect(statusMsg.textContent).toContain('Connection restored');
  });

  // TEST E: Online recovery does not cause a reload loop
  it('E. Online recovery does not cause a reload loop: debounce and single execution per event', async () => {
    document.body.innerHTML = `
      <p id="status-msg" class="status-msg"></p>
      <div class="actions">
        <button type="button" id="retry-btn" class="btn btn-primary" onclick="verifyAndRecover(true)">Retry Connection</button>
        <button type="button" id="back-btn" class="btn btn-outline" onclick="handleGoBack()">Return to Previous Screen</button>
      </div>
    `;

    vi.useFakeTimers();

    const replaceMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { pathname: '/', search: '', replace: replaceMock },
    });

    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    globalThis.fetch = fetchMock;

    const script = extractFallbackScript();
    new Function(script)();

    expect(capturedOnlineListeners.length).toBe(1);

    // Trigger the online listener
    capturedOnlineListeners[0](new Event('online'));

    // Before timer advances, probe has not run
    expect(fetchMock).not.toHaveBeenCalled();

    // Advance by 1000ms debounce
    vi.advanceTimersByTime(1000);

    // Now probe has been called once
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/?probe='),
      expect.objectContaining({ method: 'HEAD', cache: 'no-store', redirect: 'manual' })
    );

    vi.useRealTimers();
  });

  // TEST F: 401/403/authentication redirects are not falsely presented as offline
  describe('F. Authentication responses & redirect handling (Task 2)', () => {
    it('F1. Navigation request receiving 401/403 passes through directly without serving offline fallback', async () => {
      const { listeners } = setupSwEnvironment();
      const fetchListeners = listeners['fetch'];

      const mockAuthResponse = new Response('{"error":"Unauthorized"}', {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });

      globalThis.fetch = vi.fn().mockResolvedValue(mockAuthResponse);

      let respondedWithPromise: Promise<Response> | null = null;
      const mockEvent = {
        request: {
          method: 'GET',
          mode: 'navigate',
          url: 'https://sicklecare-staging.vercel.app/dashboard',
        },
        respondWith: vi.fn((p) => {
          respondedWithPromise = p;
        }),
        waitUntil: vi.fn(),
      };

      fetchListeners[0](mockEvent);
      const response = await respondedWithPromise!;

      // 401 must pass through directly to client, NOT become offline fallback
      expect(response.status).toBe(401);
      const body = await response.text();
      expect(body).not.toContain("You're Currently Offline");
    });

    it('F2. Active probe receiving HTTP 401/403 confirms server is reachable and proceeds to app navigation', async () => {
      document.body.innerHTML = `
        <p id="status-msg" class="status-msg"></p>
        <button id="retry-btn">Retry</button>
      `;

      const replaceMock = vi.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { pathname: '/auth', search: '', replace: replaceMock },
      });

      globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));

      const script = extractFallbackScript();
      new Function(script)();

      (window as any).verifyAndRecover(true);
      await new Promise((r) => setTimeout(r, 50));

      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/?probe='),
        expect.objectContaining({ method: 'HEAD', cache: 'no-store', redirect: 'manual' })
      );
      expect(replaceMock).toHaveBeenCalledWith('/auth');
    });

    it('F3. Active probe receiving HTTP 307 external redirect resolves via redirect: manual without cross-origin CORS failure', async () => {
      document.body.innerHTML = `
        <p id="status-msg" class="status-msg"></p>
        <button id="retry-btn">Retry</button>
      `;

      const replaceMock = vi.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { pathname: '/', search: '', replace: replaceMock },
      });

      // In browser fetch with redirect: 'manual', an HTTP 302/307 produces an opaqueredirect Response
      const opaqueRedirectResponse = {
        status: 0,
        type: 'opaqueredirect',
        ok: false,
        headers: new Headers(),
      } as unknown as Response;

      globalThis.fetch = vi.fn().mockResolvedValue(opaqueRedirectResponse);

      const script = extractFallbackScript();
      new Function(script)();

      (window as any).verifyAndRecover(true);
      await new Promise((r) => setTimeout(r, 50));

      // Must resolve probe and proceed to app navigation, NOT throw a CORS error or claim offline
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/?probe='),
        expect.objectContaining({ method: 'HEAD', cache: 'no-store', redirect: 'manual' })
      );
      expect(replaceMock).toHaveBeenCalledWith('/');
    });
  });

  // TEST G: Static-asset caching remains privacy-safe
  it('G. Static-asset caching remains privacy-safe: never caches dynamic HTML, APIs, medical ID, or credentials', () => {
    const { listeners } = setupSwEnvironment();
    const fetchListeners = listeners['fetch'];

    const privateUrls = [
      'https://sicklecare-staging.vercel.app/api/auth/session',
      'https://sicklecare-staging.vercel.app/api/crisis-logs',
      'https://sicklecare-staging.vercel.app/api/medical-id',
      'https://sicklecare-staging.vercel.app/api/hydration-logs',
      'https://sicklecare-staging.vercel.app/dashboard',
      'https://sicklecare-staging.vercel.app/records',
    ];

    for (const url of privateUrls) {
      const mockEvent = {
        request: {
          method: 'GET',
          mode: 'cors',
          url,
        },
        respondWith: vi.fn(),
        waitUntil: vi.fn(),
      };

      fetchListeners[0](mockEvent);

      // Must be pure network pass-through (respondWith not called for non-allowlist static assets)
      expect(mockEvent.respondWith).not.toHaveBeenCalled();
    }
  });

  // TEST H: Existing offline data stores are preserved
  it('H. Existing offline data stores are preserved: cache activation purges old static caches only, never IndexedDB', async () => {
    const { listeners, caches } = setupSwEnvironment();
    const activateListeners = listeners['activate'];
    expect(activateListeners).toBeDefined();

    let waitUntilPromise: Promise<any> | null = null;
    const mockEvent = {
      waitUntil: vi.fn((p) => {
        waitUntilPromise = p;
      }),
    };

    activateListeners[0](mockEvent);
    expect(mockEvent.waitUntil).toHaveBeenCalled();

    await waitUntilPromise;

    // Verifies caches.delete was called ONLY for old static version 'sickle-care-static-v0'
    expect(caches.delete).toHaveBeenCalledWith('sickle-care-static-v0');
    // Does NOT delete current cache
    expect(caches.delete).not.toHaveBeenCalledWith('sickle-care-static-v1');
    // Does NOT delete non-static caches
    expect(caches.delete).not.toHaveBeenCalledWith('unrelated-cache');

    // Asserts sw.js source never calls IndexedDB APIs
    expect(swSource).not.toContain('indexedDB');
  });
});
