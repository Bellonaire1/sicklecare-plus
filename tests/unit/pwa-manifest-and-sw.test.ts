import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

vi.mock('next/font/google', () => ({
  DM_Sans: () => ({
    variable: '--font-family-base',
  }),
}));

vi.mock('next/image', () => ({
  default: (props: any) => React.createElement('img', props),
}));

import manifest from '@/app/manifest';
import OfflinePage from '@/app/offline/page';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';
import { metadata } from '@/app/layout';
import MarketingPage from '@/app/page';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('PWA Foundation, Manifest, and Offline Shell Tests (Prompt 03J / 03J.1 / 03J.2)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
    vi.restoreAllMocks();
  });

  describe('Web App Manifest (src/app/manifest.ts)', () => {
    it('returns a valid W3C compliant manifest with correct brand identity and standalone display', () => {
      const data = manifest();

      expect(data.name).toBe('Sickle Care+');
      expect(data.short_name).toBe('SickleCare+');
      expect(data.id).toBe('/');
      expect(data.start_url).toBe('/');
      expect(data.display).toBe('standalone');
      expect(data.background_color).toBe('#fcfcfc');
      expect(data.theme_color).toBe('#004D40'); // Deep Teal Blue
      expect(data.scope).toBe('/');

      expect(Array.isArray(data.icons)).toBe(true);
      expect(data.icons?.length).toBeGreaterThanOrEqual(3);

      // Verify working icon paths, MIME types, and purposes
      const svgIcon = data.icons?.find((icon) => icon.type === 'image/svg+xml');
      expect(svgIcon).toBeDefined();
      expect(svgIcon?.src).toBe('/icon.svg');

      const png192 = data.icons?.find((icon) => icon.sizes === '192x192' && icon.type === 'image/png');
      expect(png192).toBeDefined();
      expect(png192?.src).toBe('/icon-192.png');
      expect(png192?.purpose).toBe('any');

      const png512 = data.icons?.find((icon) => icon.sizes === '512x512' && icon.type === 'image/png' && icon.purpose === 'any');
      expect(png512).toBeDefined();
      expect(png512?.src).toBe('/icon-512.png');

      const maskable512 = data.icons?.find((icon) => icon.purpose === 'maskable');
      expect(maskable512).toBeDefined();
      expect(maskable512?.src).toBe('/icon-maskable-512.png');
      expect(maskable512?.type).toBe('image/png');
      expect(maskable512?.sizes).toBe('512x512');
    });

    it('ensures referenced public icons exist on the filesystem and are valid binary PNG/SVG files', () => {
      // 1. SVG Icon
      const publicIconPath = path.join(process.cwd(), 'public', 'icon.svg');
      expect(fs.existsSync(publicIconPath)).toBe(true);
      const iconContent = fs.readFileSync(publicIconPath, 'utf-8');
      expect(iconContent).toContain('<svg');
      expect(iconContent).toContain('#004D40'); // Deep Teal Blue

      // 2. PNG 192x192
      const png192Path = path.join(process.cwd(), 'public', 'icon-192.png');
      expect(fs.existsSync(png192Path)).toBe(true);
      const png192Buf = fs.readFileSync(png192Path);
      expect(png192Buf.length).toBeGreaterThan(1000);
      expect(png192Buf.readUInt32BE(16)).toBe(192); // Width
      expect(png192Buf.readUInt32BE(20)).toBe(192); // Height

      // 3. PNG 512x512
      const png512Path = path.join(process.cwd(), 'public', 'icon-512.png');
      expect(fs.existsSync(png512Path)).toBe(true);
      const png512Buf = fs.readFileSync(png512Path);
      expect(png512Buf.length).toBeGreaterThan(2000);
      expect(png512Buf.readUInt32BE(16)).toBe(512); // Width
      expect(png512Buf.readUInt32BE(20)).toBe(512); // Height

      // 4. Maskable PNG 512x512
      const maskablePath = path.join(process.cwd(), 'public', 'icon-maskable-512.png');
      expect(fs.existsSync(maskablePath)).toBe(true);
      const maskableBuf = fs.readFileSync(maskablePath);
      expect(maskableBuf.length).toBeGreaterThan(2000);
      expect(maskableBuf.readUInt32BE(16)).toBe(512); // Width
      expect(maskableBuf.readUInt32BE(20)).toBe(512); // Height
    });

    it('confirms Android/Chrome install readiness with complete raster PNG assets and maskable safe area', () => {
      const data = manifest();

      // Criteria 1: Name and short_name
      expect(data.name).toBe('Sickle Care+');
      expect(data.short_name).toBe('SickleCare+');

      // Criteria 2: Start URL and standalone display
      expect(data.start_url).toBe('/');
      expect(data.display).toBe('standalone');

      // Criteria 3: Stable ID
      expect(data.id).toBe('/');

      // Criteria 4: Presence of 192x192 and 512x512 PNG icons required for WebAPK generation
      const has192Png = data.icons?.some((icon) => icon.sizes === '192x192' && icon.type === 'image/png');
      expect(has192Png).toBe(true);

      const has512Png = data.icons?.some((icon) => icon.sizes === '512x512' && icon.type === 'image/png');
      expect(has512Png).toBe(true);

      const hasMaskablePng = data.icons?.some((icon) => icon.purpose === 'maskable' && icon.type === 'image/png');
      expect(hasMaskablePng).toBe(true);
    });
  });

  describe('Service Worker Security and Caching Boundaries (public/sw.js)', () => {
    const swPath = path.join(process.cwd(), 'public', 'sw.js');
    const swContent = fs.readFileSync(swPath, 'utf-8');

    it('ensures sw.js file exists and contains versioned static cache name', () => {
      expect(fs.existsSync(swPath)).toBe(true);
      expect(swContent).toContain("const CACHE_VERSION = 'v1';");
      expect(swContent).toContain('const CACHE_NAME = `sickle-care-static-${CACHE_VERSION}`;');
    });

    it('enforces an explicit static allowlist and blocks dynamic/authenticated routes', () => {
      // Must define exact allowlist set
      expect(swContent).toContain('const EXACT_ALLOWLIST = new Set([');
      expect(swContent).toContain("'/icon.svg',");
      expect(swContent).toContain("'/icon-192.png',");
      expect(swContent).toContain("'/icon-512.png',");
      expect(swContent).toContain("'/icon-maskable-512.png',");
      expect(swContent).toContain("'/manifest.webmanifest',");

      // Verify isAllowedStaticAsset implementation
      expect(swContent).toContain('function isAllowedStaticAsset(pathname)');
      expect(swContent).toContain("pathname.startsWith('/_next/static/')");

      // Verify bypass rule: if not on allowlist, return immediately (network-only)
      expect(swContent).toContain('if (!isAllowedStaticAsset(url.pathname)) {');
    });

    it('contains isSafeToCache guard to prevent caching redirects, cookies, non-200 responses, or private/no-store assets', () => {
      expect(swContent).toContain('function isSafeToCache(response)');
      expect(swContent).toContain('response.status !== 200');
      expect(swContent).toContain("response.type !== 'basic'");
      expect(swContent).toContain('response.redirected');
      expect(swContent).toContain("response.headers.has('set-cookie')");
      expect(swContent).toContain("cc.includes('no-store')");
      expect(swContent).toContain("cc.includes('private')");
    });

    it('ensures offline navigation fallback is genuinely self-contained without framework asset dependencies', () => {
      expect(swContent).toContain('const STANDALONE_FALLBACK_HTML = `<!DOCTYPE html>');

      // Extract the fallback HTML template
      const match = swContent.match(/const STANDALONE_FALLBACK_HTML = `([\s\S]*?)`;/);
      expect(match).not.toBeNull();
      const fallbackHtml = match![1];

      // Must have inline styling and zero external stylesheet links or script tags
      expect(fallbackHtml).toContain('<style>');
      expect(fallbackHtml).not.toContain('<link rel="stylesheet"');
      expect(fallbackHtml).not.toContain('<script src=');

      // Must have working inline retry and back button actions with active connectivity probe
      expect(fallbackHtml).toContain('onclick="verifyAndRecover(true)"');
      expect(fallbackHtml).toContain('onclick="handleGoBack()"');
      expect(fallbackHtml).toContain("window.addEventListener('online'");

      // Must clearly communicate offline status and Emergency Medical ID locking
      expect(fallbackHtml).toContain("You're Currently Offline");
      expect(fallbackHtml).toContain('Health Logging (Open Tabs Only)');
      expect(fallbackHtml).toContain('Emergency Medical ID (Identity-Locked)');
      expect(fallbackHtml).toContain('remains locked on cold offline start');
      expect(fallbackHtml).toContain('Sickle Care+ does not provide automatic emergency dispatch');
    });

    it('handles navigation requests via network-first returning standalone fallback on failure without caching navigation responses', () => {
      expect(swContent).toContain("request.mode === 'navigate'");
      expect(swContent).toContain('STANDALONE_FALLBACK_HTML');
      expect(swContent).toContain("status: 503");

      // Extract the navigation block specifically
      const navBlockMatch = swContent.match(/if \(request\.mode === 'navigate'\) \{([\s\S]*?)\n  \}/);
      expect(navBlockMatch).not.toBeNull();
      expect(navBlockMatch![1]).not.toContain('cache.put');
    });

    it('ensures asynchronous cache updates use event.waitUntil and catch handlers to avoid unhandled rejections', () => {
      // Revalidation in cache hit path
      expect(swContent).toContain('event.waitUntil(revalidatePromise)');
      // Cache miss write path
      expect(swContent).toContain('event.waitUntil(cacheWritePromise)');
      // Both must handle errors safely
      expect(swContent).toContain('// Safe to ignore network or write failure during background revalidation');
      expect(swContent).toContain('// Safe to ignore cache write errors (e.g. storage quota exceeded)');
    });

    it('strictly deletes only old static caches and never touches IndexedDB databases', () => {
      expect(swContent).toContain("name.startsWith('sickle-care-static-')");
      expect(swContent).not.toContain('indexedDB.deleteDatabase');
      expect(swContent).not.toContain('indexedDB.open');
    });
  });

  describe('Service Worker Registration Component (ServiceWorkerRegister.tsx)', () => {
    it('renders null without modifying DOM tree', () => {
      const root = createRoot(container);
      act(() => {
        root.render(React.createElement(ServiceWorkerRegister));
      });
      expect(container.innerHTML).toBe('');
    });

    it('registers service worker in browser when supported', async () => {
      const mockRegister = vi.fn().mockResolvedValue({
        addEventListener: vi.fn(),
      });

      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          register: mockRegister,
        },
      });

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(ServiceWorkerRegister));
      });

      expect(mockRegister).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    });

    it('handles environments where service worker is unsupported or throws without crashing', async () => {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: undefined,
      });

      const root = createRoot(container);
      expect(() => {
        act(() => {
          root.render(React.createElement(ServiceWorkerRegister));
        });
      }).not.toThrow();
    });
  });

  describe('Offline Fallback Shell UI (src/app/offline/page.tsx)', () => {
    it('renders connectivity warning and explains feature availability accurately', () => {
      const root = createRoot(container);
      act(() => {
        root.render(React.createElement(OfflinePage));
      });

      // Title & Connectivity Message
      const title = container.querySelector('[data-testid="offline-title"]');
      expect(title?.textContent).toContain("You're Currently Offline");

      const desc = container.querySelector('[data-testid="offline-desc"]');
      expect(desc?.textContent).toContain('detected no internet connection');

      // Feature Breakdown: Health logging is only available in open tabs (no cold-start claim)
      const loggingFeature = container.querySelector('[data-testid="feature-logging"]');
      expect(loggingFeature).not.toBeNull();
      expect(loggingFeature?.textContent).toContain('Health Logging (Open Tabs Only)');
      expect(loggingFeature?.textContent).toContain('If you already have your Dashboard or Log screen open in an active tab');
      expect(loggingFeature?.textContent).toContain('New screens cannot be opened while disconnected');

      // Feature Breakdown: Emergency Medical ID is LOCKED on cold start
      const medicalIdFeature = container.querySelector('[data-testid="feature-medical-id"]');
      expect(medicalIdFeature).not.toBeNull();
      expect(medicalIdFeature?.textContent).toContain('Emergency Medical ID (Identity-Locked)');
      expect(medicalIdFeature?.textContent).toContain(
        'remains locked on cold offline start. It is only visible if your identity was already verified in this session before losing connectivity.',
      );

      // Feature Breakdown: Cloud features are online only
      const cloudFeature = container.querySelector('[data-testid="feature-online-only"]');
      expect(cloudFeature?.textContent).toContain('Cloud Features (Online Only)');

      // Actions: Retry Connection and Return to Previous Screen (no dead links)
      const retryBtn = container.querySelector('[data-testid="retry-btn"]');
      expect(retryBtn).not.toBeNull();
      expect(retryBtn?.textContent).toContain('Retry Connection');

      const backBtn = container.querySelector('[data-testid="back-btn"]');
      expect(backBtn).not.toBeNull();
      expect(backBtn?.textContent).toContain('Return to Previous Screen');

      expect(container.querySelector('[data-testid="log-link"]')).toBeNull();
      expect(container.querySelector('[data-testid="dashboard-link"]')).toBeNull();

      // Safety Disclaimers: No lock screen access, no emergency dispatch
      const disclaimer = container.querySelector('[data-testid="offline-disclaimer"]');
      expect(disclaimer?.textContent).toContain('not accessible from a locked phone');
      expect(disclaimer?.textContent).toContain('does not provide automatic emergency dispatch');
    });

    it('verifies connectivity and navigates to target route when Retry Connection is clicked and online', async () => {
      const replaceMock = vi.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: {
          pathname: '/offline',
          search: '',
          replace: replaceMock,
        },
      });

      // Mock successful probe
      const originalFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

      const root = createRoot(container);
      await act(async () => {
        root.render(React.createElement(OfflinePage));
      });

      const retryBtn = container.querySelector('[data-testid="retry-btn"]') as HTMLButtonElement;
      await act(async () => {
        retryBtn.click();
      });

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/?probe='),
        expect.objectContaining({ method: 'HEAD', cache: 'no-store', redirect: 'manual' })
      );
      expect(replaceMock).toHaveBeenCalledWith('/');

      global.fetch = originalFetch;
    });

    it('triggers window.history.back when Return to Previous Screen is clicked and history length > 1', () => {
      const backMock = vi.fn();
      Object.defineProperty(window, 'history', {
        configurable: true,
        value: { back: backMock, length: 2 },
      });

      const root = createRoot(container);
      act(() => {
        root.render(React.createElement(OfflinePage));
      });

      const backBtn = container.querySelector('[data-testid="back-btn"]') as HTMLButtonElement;
      act(() => {
        backBtn.click();
      });

      expect(backMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('Product Copy Safety (Global Metadata & Homepage)', () => {
    it('ensures global layout metadata does not make unsupported medical or emergency claims', () => {
      const desc = metadata.description || '';

      // Unsupported claims must not be present
      expect(desc).not.toContain('crisis prediction');
      expect(desc).not.toContain('crisis prevention');
      expect(desc).not.toContain('emergency response');
      expect(desc).not.toContain('dispatch');
      expect(desc).not.toContain('care coordination');
      expect(desc).not.toContain('seamless collaboration');

      // Accurately framed copy must be present
      expect(desc).toContain('symptom and hydration tracking');
      expect(desc).toContain('medication reminders');
      expect(desc).toContain('emergency medical identification');
    });

    it('ensures homepage hero does not claim crisis prediction, automated dispatch, or unbuilt care coordination', () => {
      const root = createRoot(container);
      act(() => {
        root.render(React.createElement(MarketingPage));
      });

      const text = container.textContent || '';

      // Unsupported claims must not be present
      expect(text).not.toContain('crisis prediction');
      expect(text).not.toContain('emergency response');
      expect(text).not.toContain('dispatch');
      expect(text).not.toContain('seamless collaboration with your care team');
      expect(text).not.toContain('anticipate crises before they escalate');
      expect(text).not.toContain('care coordination');

      // Accurate, restrained claims must be present
      expect(text).toContain('daily symptom, pain, and hydration tracking');
      expect(text).toContain('medication reminders');
      expect(text).toContain('emergency medical identification');
    });
  });
});
