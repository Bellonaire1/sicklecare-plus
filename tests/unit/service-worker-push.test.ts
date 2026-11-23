import { describe, expect, it, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Service Worker Push & Click Event Handling (Prompt 03AO / 03AP)', () => {
  const swPath = path.join(process.cwd(), 'public', 'sw.js');
  const swContent = fs.readFileSync(swPath, 'utf8');

  it('contains push event listener registered with self.addEventListener', () => {
    expect(swContent).toContain("self.addEventListener('push'");
  });

  it('contains notificationclick event listener registered with self.addEventListener', () => {
    expect(swContent).toContain("self.addEventListener('notificationclick'");
  });

  it('enforces strictly fixed generic title and options for lock-screen privacy (Item D)', () => {
    expect(swContent).toContain("const GENERIC_NOTIFICATION_TITLE = 'Reminder'");
    expect(swContent).toContain("body: 'You have a scheduled reminder.'");
    expect(swContent).toContain("tag: 'care-reminder'");
    expect(swContent).toContain("url: '/dashboard/medications'");
  });

  it('restricts notification destination URL strictly to /dashboard/medications', () => {
    expect(swContent).toContain("const targetPath = '/dashboard/medications'");
  });

  describe('Simulated Push and NotificationClick Execution (Prompt 03AP)', () => {
    let listeners: Record<string, Function> = {};
    let mockRegistration: { showNotification: any };
    let mockClients: { matchAll: any; openWindow: any };

    beforeEach(() => {
      listeners = {};
      mockRegistration = {
        showNotification: vi.fn().mockResolvedValue(undefined),
      };
      mockClients = {
        matchAll: vi.fn(),
        openWindow: vi.fn().mockResolvedValue(undefined),
      };

      const mockSelf = {
        addEventListener: (event: string, handler: Function) => {
          listeners[event] = handler;
        },
        registration: mockRegistration,
      };

      // Extract the background push code block from sw.js
      const pushBlockMatch = swContent.match(
        /\/\/ BACKGROUND PUSH NOTIFICATIONS[\s\S]*/
      );
      expect(pushBlockMatch).not.toBeNull();

      const pushCode = pushBlockMatch![0];
      const runFn = new Function('self', 'clients', pushCode);
      runFn(mockSelf, mockClients);
    });

    it('shows strictly generic notification when push event has no data', async () => {
      expect(listeners['push']).toBeDefined();

      let waitedPromise: Promise<any> | null = null;
      const mockEvent = {
        data: null,
        waitUntil: (p: Promise<any>) => {
          waitedPromise = p;
        },
      };

      listeners['push'](mockEvent);
      expect(waitedPromise).not.toBeNull();
      await waitedPromise;

      expect(mockRegistration.showNotification).toHaveBeenCalledWith('Reminder', {
        body: 'You have a scheduled reminder.',
        tag: 'care-reminder',
        data: {
          url: '/dashboard/medications',
        },
      });
    });

    it('shows strictly generic notification even if push payload attempts to supply medication names or custom titles', async () => {
      let waitedPromise: Promise<any> | null = null;
      const mockEvent = {
        data: {
          json: () => ({
            title: 'Take Hydroxyurea 500mg',
            body: 'Sickle cell medication alert',
            url: 'https://evil.com/phish',
          }),
          text: () => 'malicious payload',
        },
        waitUntil: (p: Promise<any>) => {
          waitedPromise = p;
        },
      };

      listeners['push'](mockEvent);
      await waitedPromise;

      // Lock-screen privacy: payload is completely ignored; strictly generic notification shown
      expect(mockRegistration.showNotification).toHaveBeenCalledWith('Reminder', {
        body: 'You have a scheduled reminder.',
        tag: 'care-reminder',
        data: {
          url: '/dashboard/medications',
        },
      });
    });

    it('notificationclick closes notification and focuses existing window if present', async () => {
      expect(listeners['notificationclick']).toBeDefined();

      const mockNotification = {
        close: vi.fn(),
        data: { url: '/dashboard/medications' },
      };

      const mockClient = {
        url: 'https://sicklecare.app/dashboard/medications',
        focus: vi.fn().mockResolvedValue(undefined),
      };

      mockClients.matchAll.mockResolvedValue([mockClient]);

      let waitedPromise: Promise<any> | null = null;
      const mockEvent = {
        notification: mockNotification,
        waitUntil: (p: Promise<any>) => {
          waitedPromise = p;
        },
      };

      listeners['notificationclick'](mockEvent);
      await waitedPromise;

      expect(mockNotification.close).toHaveBeenCalledTimes(1);
      expect(mockClient.focus).toHaveBeenCalledTimes(1);
      expect(mockClients.openWindow).not.toHaveBeenCalled();
    });

    it('notificationclick opens window if no matching window is open', async () => {
      const mockNotification = {
        close: vi.fn(),
        data: { url: '/dashboard/medications' },
      };

      mockClients.matchAll.mockResolvedValue([]);

      let waitedPromise: Promise<any> | null = null;
      const mockEvent = {
        notification: mockNotification,
        waitUntil: (p: Promise<any>) => {
          waitedPromise = p;
        },
      };

      listeners['notificationclick'](mockEvent);
      await waitedPromise;

      expect(mockNotification.close).toHaveBeenCalledTimes(1);
      expect(mockClients.openWindow).toHaveBeenCalledWith('/dashboard/medications');
    });
  });
});
