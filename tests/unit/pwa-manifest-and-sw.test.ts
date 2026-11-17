import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';
import manifest from '@/app/manifest';
import OfflinePage from '@/app/offline/page';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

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
      expect(data.start_url).toBe('/');
      expect(data.display).toBe('standalone');
      expect(data.background_color).toBe('#fcfcfc');
      expect(data.theme_color).toBe('#004D40'); // Deep Teal Blue
      expect(data.scope).toBe('/');

      expect(Array.isArray(data.icons)).toBe(true);
      expect(data.icons?.length).toBeGreaterThanOrEqual(1);

      // Verify working icon paths and purposes
      const standardIcon = data.icons?.find((icon) => icon.purpose === 'any');
      expect(standardIcon).toBeDefined();
      expect(standardIcon?.src).toBe('/icon.svg');
      expect(standardIcon?.type).toBe('image/svg+xml');

      const maskableIcon = data.icons?.find((icon) => icon.purpose === 'maskable');
      expect(maskableIcon).toBeDefined();
      expect(maskableIcon?.src).toBe('/icon.svg');
      expect(maskableIcon?.type).toBe('image/svg+xml');
    });

    it('ensures referenced public icons exist on the filesystem and are valid SVG', () => {
      const publicIconPath = path.join(process.cwd(), 'public', 'icon.svg');
      expect(fs.existsSync(publicIconPath)).toBe(true);
      const iconContent = fs.readFileSync(publicIconPath, 'utf-8');
      expect(iconContent).toContain('<svg');
      expect(iconContent).toContain('#004D40'); // Deep Teal Blue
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
      expect(swContent).toContain("'/manifest.webmanifest',");

      // Verify isAllowedStaticAsset implementation
      expect(swContent).toContain('function isAllowedStaticAsset(pathname)');
      expect(swContent).toContain("pathname.startsWith('/_next/static/')");

      // Verify bypass rule: if not on allowlist, return immediately (network-only)
      expect(swContent).toContain('if (!isAllowedStaticAsset(url.pathname)) {');
    });

    it('contains isSafeToCache guard to prevent caching redirects, cookies, or non-200 responses', () => {
      expect(swContent).toContain('function isSafeToCache(response)');
      expect(swContent).toContain('response.status !== 200');
      expect(swContent).toContain("response.type !== 'basic'");
      expect(swContent).toContain('response.redirected');
      expect(swContent).toContain("response.headers.has('set-cookie')");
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

      // Must have working inline retry and back button actions
      expect(fallbackHtml).toContain('onclick="window.location.reload()"');
      expect(fallbackHtml).toContain('onclick="if(window.history.length>1){window.history.back();}else{window.location.reload();}"');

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

    it('triggers window.location.reload when Retry Connection is clicked', () => {
      const reloadMock = vi.fn();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { reload: reloadMock },
      });

      const root = createRoot(container);
      act(() => {
        root.render(React.createElement(OfflinePage));
      });

      const retryBtn = container.querySelector('[data-testid="retry-btn"]') as HTMLButtonElement;
      act(() => {
        retryBtn.click();
      });

      expect(reloadMock).toHaveBeenCalledTimes(1);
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
});
