// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { GET as getVapidPublicKeyRoute } from '@/app/api/notifications/vapid-public-key/route';
import {
  GET as getPreferencesRoute,
  PUT as updatePreferencesRoute,
} from '@/app/api/notifications/preferences/route';
import {
  POST as registerSubscriptionRoute,
  DELETE as revokeSubscriptionRoute,
} from '@/app/api/notifications/push-subscription/route';
import {
  POST as cronMedicationRemindersRoute,
  GET as cronGetRoute,
} from '@/app/api/cron/medication-reminders/route';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import {
  decryptSubscriptionKey,
  encryptSubscriptionKey,
  isSubscriptionEncryptionConfigured,
} from '@/lib/notifications/vapid';

vi.mock('@/lib/db', () => ({
  prisma: {
    reminderPreference: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    pushSubscription: {
      findUnique: vi.fn(),
      create: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    user: {
      findMany: vi.fn(),
    },
    medicationDeliveryLog: {
      create: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

vi.mock('@/lib/auth/session', () => ({
  getSession: vi.fn(),
}));

describe('Background Medication Reminder APIs (Prompt 03AO)', () => {
  const warriorAlphaSession = {
    userId: 'warrior-alpha',
    role: 'WARRIOR' as const,
    expires: Date.now() + 3600_000,
  };

  const warriorBetaSession = {
    userId: 'warrior-beta',
    role: 'WARRIOR' as const,
    expires: Date.now() + 3600_000,
  };

  const caregiverSession = {
    userId: 'caregiver-1',
    role: 'CAREGIVER' as const,
    expires: Date.now() + 3600_000,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.PUSH_DATA_ENCRYPTION_KEY;
    delete process.env.CRON_SECRET;
  });

  describe('GET /api/notifications/vapid-public-key', () => {
    it('returns 401 when unauthenticated', async () => {
      vi.mocked(getSession).mockResolvedValue(null);
      const res = await getVapidPublicKeyRoute();
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.code).toBe('UNAUTHENTICATED');
    });

    it('returns configured: false when VAPID keys are missing', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      const res = await getVapidPublicKeyRoute();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.configured).toBe(false);
      expect(data.publicKey).toBeNull();
    });

    it('reports delivery disabled when server keys exist but background dispatch is off', async () => {
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public-vapid-key-123';
      process.env.VAPID_PRIVATE_KEY = 'test-private-vapid-key-456';
      process.env.PUSH_DATA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      process.env.MEDICATION_PUSH_DISPATCH_ENABLED = 'false';
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      const res = await getVapidPublicKeyRoute();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.configured).toBe(true);
      expect(data.deliveryEnabled).toBe(false);
    });

    it('returns configured: true and the public key when configured (Prompt 03AU)', () => {
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public-vapid-key-123';
      process.env.VAPID_PRIVATE_KEY = 'test-private-vapid-key-456';
      process.env.PUSH_DATA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);

      return getVapidPublicKeyRoute().then(async (res) => {
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.configured).toBe(true);
        expect(data.publicKey).toBe('test-public-vapid-key-123');
      });
    });

    it('returns configured: false when PUSH_DATA_ENCRYPTION_KEY is missing even if VAPID keys exist (Prompt 03AU)', async () => {
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public-vapid-key-123';
      process.env.VAPID_PRIVATE_KEY = 'test-private-vapid-key-456';
      delete process.env.PUSH_DATA_ENCRYPTION_KEY;
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);

      const res = await getVapidPublicKeyRoute();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.configured).toBe(false);
      expect(data.publicKey).toBeNull();
    });

    it('returns configured: false when PUSH_DATA_ENCRYPTION_KEY is a weak passphrase or invalid format (Prompt 03AW)', async () => {
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public-vapid-key-123';
      process.env.VAPID_PRIVATE_KEY = 'test-private-vapid-key-456';
      process.env.PUSH_DATA_ENCRYPTION_KEY = 'weak-passphrase-not-64-hex';
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);

      const res = await getVapidPublicKeyRoute();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.configured).toBe(false);
      expect(data.publicKey).toBeNull();
    });
  });

  describe('GET & PUT /api/notifications/preferences', () => {
    it('returns 401 when unauthenticated', async () => {
      vi.mocked(getSession).mockResolvedValue(null);
      const res = await getPreferencesRoute();
      expect(res.status).toBe(401);
    });

    it('returns 403 when non-warrior accesses preferences', async () => {
      vi.mocked(getSession).mockResolvedValue(caregiverSession);
      const res = await getPreferencesRoute();
      expect(res.status).toBe(403);
    });

    it('returns default preferences (disabled, null timezone) when none exist (Prompt 03AP Item C)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      vi.mocked(prisma.reminderPreference.findUnique).mockResolvedValue(null);

      const res = await getPreferencesRoute();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.enabled).toBe(false);
      expect(data.timezone).toBeNull();
    });

    it('returns stored preferences when found', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      vi.mocked(prisma.reminderPreference.findUnique).mockResolvedValue({
        id: 'pref-1',
        userId: 'warrior-alpha',
        enabled: true,
        timezone: 'Europe/London',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const res = await getPreferencesRoute();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.enabled).toBe(true);
      expect(data.timezone).toBe('Europe/London');
    });

    it('rejects invalid IANA timezone with 400', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      const req = new Request('http://localhost/api/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true, timezone: 'Mars/Phobos' }),
      });

      const res = await updatePreferencesRoute(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(data.field).toBe('timezone');
    });

    it('upserts valid preferences and returns updated record', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      vi.mocked(prisma.reminderPreference.upsert).mockResolvedValue({
        id: 'pref-1',
        userId: 'warrior-alpha',
        enabled: true,
        timezone: 'America/New_York',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const req = new Request('http://localhost/api/notifications/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true, timezone: 'America/New_York' }),
      });

      const res = await updatePreferencesRoute(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.enabled).toBe(true);
      expect(data.timezone).toBe('America/New_York');
      expect(prisma.reminderPreference.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'warrior-alpha' },
          create: expect.objectContaining({ userId: 'warrior-alpha', enabled: true, timezone: 'America/New_York' }),
        })
      );
    });
  });

  describe('POST & DELETE /api/notifications/push-subscription', () => {
    beforeEach(() => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    });

    const validSubscriptionPayload = {
      endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc123xyz',
      keys: {
        p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QT9t0PPM6m0EIIPT5HJW8w3N076o1W',
        auth: 'tBHItJI5svbpez7KI4CCXg',
      },
      userAgent: 'Mozilla/5.0 (Android; Mobile)',
    };

    it('returns 401 when unauthenticated', async () => {
      vi.mocked(getSession).mockResolvedValue(null);
      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(401);
    });

    it('returns 403 when caregiver tries to register push subscription', async () => {
      vi.mocked(getSession).mockResolvedValue(caregiverSession);
      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(403);
    });

    it('rejects registration with 503 before database lookup when PUSH_DATA_ENCRYPTION_KEY is missing (Prompt 03AU)', async () => {
      delete process.env.PUSH_DATA_ENCRYPTION_KEY;
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(503);
      const data = await res.json();
      expect(data.code).toBe('CONFIGURATION_ERROR');
      // Must not query database or create records
      expect(prisma.pushSubscription.findUnique).not.toHaveBeenCalled();
      expect(prisma.pushSubscription.create).not.toHaveBeenCalled();
    });

    it('rejects registration with 503 before database lookup when PUSH_DATA_ENCRYPTION_KEY is weak/invalid (Prompt 03AW)', async () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = 'arbitrary-weak-passphrase';
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(503);
      const data = await res.json();
      expect(data.code).toBe('CONFIGURATION_ERROR');
      expect(prisma.pushSubscription.findUnique).not.toHaveBeenCalled();
      expect(prisma.pushSubscription.create).not.toHaveBeenCalled();
    });

    it('validates subscription payload format (rejects non-URL endpoint)', async () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...validSubscriptionPayload, endpoint: 'not-a-valid-url' }),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(data.field).toBe('endpoint');
    });

    it('encrypts sensitive keys at rest when PUSH_DATA_ENCRYPTION_KEY is configured', async () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      vi.mocked(prisma.pushSubscription.findUnique).mockResolvedValue(null);

      let savedRecord: any = null;
      vi.mocked(prisma.pushSubscription.create).mockImplementation(((args: any) => {
        savedRecord = args.data;
        return Promise.resolve({
          id: 'sub-1',
          ...args.data,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }) as any);

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.id).toBe('sub-1');

      // Verify that stored keys are encrypted
      expect(savedRecord).toBeDefined();
      expect(savedRecord.p256dhKey).toMatch(/^enc:gcm:/);
      expect(savedRecord.authKey).toMatch(/^enc:gcm:/);

      // Verify they can be decrypted back to original
      const decryptedP256dh = decryptSubscriptionKey(savedRecord.p256dhKey);
      const decryptedAuth = decryptSubscriptionKey(savedRecord.authKey);
      expect(decryptedP256dh).toBe(validSubscriptionPayload.keys.p256dh);
      expect(decryptedAuth).toBe(validSubscriptionPayload.keys.auth);
    });

    it('rejects subscription registration when endpoint belongs to another active user (Prompt 03AP Item A - 409 Conflict)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorBetaSession);
      // Endpoint currently belongs to Alpha and is active
      vi.mocked(prisma.pushSubscription.findUnique).mockResolvedValue({
        id: 'sub-alpha',
        userId: 'warrior-alpha',
        endpoint: validSubscriptionPayload.endpoint,
        p256dhKey: 'enc:gcm:123456789012:1234567890123456:abcdef',
        authKey: 'enc:gcm:123456789012:1234567890123456:abcdef',
        userAgent: null,
        revokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('SUBSCRIPTION_CONFLICT');
      expect(prisma.pushSubscription.update).not.toHaveBeenCalled();
      expect(prisma.pushSubscription.create).not.toHaveBeenCalled();
    });

    it('allows same-owner re-registration by updating keys and clearing revokedAt (Prompt 03AP Item A)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      vi.mocked(prisma.pushSubscription.findUnique).mockResolvedValue({
        id: 'sub-alpha',
        userId: 'warrior-alpha', // same owner
        endpoint: validSubscriptionPayload.endpoint,
        p256dhKey: 'enc:gcm:123456789012:1234567890123456:oldkey',
        authKey: 'enc:gcm:123456789012:1234567890123456:oldauth',
        userAgent: null,
        revokedAt: new Date(), // previously revoked
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      vi.mocked(prisma.pushSubscription.update).mockResolvedValue({
        id: 'sub-alpha',
        userId: 'warrior-alpha',
        endpoint: validSubscriptionPayload.endpoint,
        p256dhKey: 'enc:gcm:123456789012:1234567890123456:newkey',
        authKey: 'enc:gcm:123456789012:1234567890123456:newauth',
        userAgent: null,
        revokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.id).toBe('sub-alpha');
      expect(prisma.pushSubscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'sub-alpha' },
          data: expect.objectContaining({ revokedAt: null }),
        })
      );
    });

    it('allows shared-device re-registration by deleting revoked foreign subscription (Prompt 03AP Item A)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorBetaSession);
      // Old subscription belonged to Alpha, but was revoked upon logout
      vi.mocked(prisma.pushSubscription.findUnique).mockResolvedValue({
        id: 'sub-alpha-revoked',
        userId: 'warrior-alpha',
        endpoint: validSubscriptionPayload.endpoint,
        p256dhKey: 'enc:gcm:123456789012:1234567890123456:oldkey',
        authKey: 'enc:gcm:123456789012:1234567890123456:oldauth',
        userAgent: null,
        revokedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      vi.mocked(prisma.pushSubscription.create).mockResolvedValue({
        id: 'sub-beta-new',
        userId: 'warrior-beta',
        endpoint: validSubscriptionPayload.endpoint,
        p256dhKey: 'enc:gcm:123456789012:1234567890123456:newkey',
        authKey: 'enc:gcm:123456789012:1234567890123456:newauth',
        userAgent: null,
        revokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.id).toBe('sub-beta-new');
      expect(prisma.pushSubscription.delete).toHaveBeenCalledWith({
        where: { id: 'sub-alpha-revoked' },
      });
      expect(prisma.pushSubscription.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ userId: 'warrior-beta' }),
        })
      );
    });

    it('rejects SSRF endpoint targets including private IPs, localhost, and non-push hosts (Prompt 03AU)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);

      const ssrfTargets = [
        'http://updates.push.services.mozilla.com/wpush/v2/abc', // non-https
        'https://localhost/push',
        'https://127.0.0.1/push',
        'https://10.0.0.1/push',
        'https://172.16.0.1/push',
        'https://192.168.1.1/push',
        'https://169.254.169.254/latest/meta-data',
        'https://internal.corp/push',
        'https://push.example.com:8443/wpush', // non-443 port
        'https://attacker.example.org/webhook', // arbitrary external host
        'https://google.com/webhook', // broad google.com domain (not FCM)
        'https://storage.googleapis.com/bucket/push', // non-FCM googleapis
      ];

      for (const target of ssrfTargets) {
        const req = new Request('http://localhost/api/notifications/push-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...validSubscriptionPayload, endpoint: target }),
        });

        const res = await registerSubscriptionRoute(req);
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.code).toBe('INVALID_INPUT');
        expect(data.field).toBe('endpoint');
      }
    });

    it('accepts legitimate browser Web Push gateway endpoints (Prompt 03AU)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      vi.mocked(prisma.pushSubscription.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.pushSubscription.create).mockResolvedValue({
        id: 'sub-ok',
      } as any);

      const legitimateEndpoints = [
        'https://fcm.googleapis.com/fcm/send/sample-token',
        'https://updates.push.services.mozilla.com/wpush/v2/sample-token',
        'https://web.push.apple.com/sample-token',
        'https://db5.notify.windows.com/sample-token',
      ];

      for (const endpoint of legitimateEndpoints) {
        const req = new Request('http://localhost/api/notifications/push-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...validSubscriptionPayload, endpoint }),
        });

        const res = await registerSubscriptionRoute(req);
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.success).toBe(true);
      }
    });

    it('rejects cross-origin mutations with 403 Forbidden (Prompt 03AP Item F)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost',
          origin: 'https://attacker.example.com',
        },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.code).toBe('FORBIDDEN');
    });

    it('rejects requests exceeding 16KB payload limit with 413 (Prompt 03AP Item F)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'content-length': '20000',
        },
        body: JSON.stringify(validSubscriptionPayload),
      });

      const res = await registerSubscriptionRoute(req);
      expect(res.status).toBe(413);
      const data = await res.json();
      expect(data.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('DELETE /push-subscription prevents revoking another warrior subscription', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorBetaSession);
      vi.mocked(prisma.pushSubscription.findUnique).mockResolvedValue({
        id: 'sub-alpha',
        userId: 'warrior-alpha', // Belongs to Alpha, Beta is caller
        endpoint: validSubscriptionPayload.endpoint,
        p256dhKey: 'enc:gcm:123456789012:1234567890123456:abcdef',
        authKey: 'enc:gcm:123456789012:1234567890123456:abcdef',
        userAgent: null,
        revokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: validSubscriptionPayload.endpoint }),
      });

      const res = await revokeSubscriptionRoute(req);
      expect(res.status).toBe(403);
      expect(prisma.pushSubscription.update).not.toHaveBeenCalled();
    });

    it('DELETE /push-subscription revokes own subscription', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorAlphaSession);
      vi.mocked(prisma.pushSubscription.findUnique).mockResolvedValue({
        id: 'sub-alpha',
        userId: 'warrior-alpha',
        endpoint: validSubscriptionPayload.endpoint,
        p256dhKey: 'enc:gcm:123456789012:1234567890123456:abcdef',
        authKey: 'enc:gcm:123456789012:1234567890123456:abcdef',
        userAgent: null,
        revokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const req = new Request('http://localhost/api/notifications/push-subscription', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: validSubscriptionPayload.endpoint }),
      });

      const res = await revokeSubscriptionRoute(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(prisma.pushSubscription.update).toHaveBeenCalledWith({
        where: { id: 'sub-alpha' },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });

  describe('POST & GET /api/cron/medication-reminders (Prompt 03AP Item F)', () => {
    it('returns 401 when CRON_SECRET is not configured or empty string', async () => {
      delete process.env.CRON_SECRET;
      const req = new Request('http://localhost/api/cron/medication-reminders', {
        method: 'POST',
        headers: { authorization: 'Bearer some-token' },
      });

      const res = await cronMedicationRemindersRoute(req);
      expect(res.status).toBe(401);
    });

    it('returns 401 when provided token does not match CRON_SECRET', async () => {
      process.env.CRON_SECRET = 'super-secret-cron-token';
      const req = new Request('http://localhost/api/cron/medication-reminders', {
        method: 'POST',
        headers: { authorization: 'Bearer wrong-secret' },
      });

      const res = await cronMedicationRemindersRoute(req);
      expect(res.status).toBe(401);
    });

    it('authorizes cron execution when Bearer token matches CRON_SECRET', async () => {
      process.env.CRON_SECRET = 'super-secret-cron-token';
      vi.mocked(prisma.user.findMany).mockResolvedValue([]);

      const req = new Request('http://localhost/api/cron/medication-reminders', {
        method: 'POST',
        headers: { authorization: 'Bearer super-secret-cron-token' },
      });

      const res = await cronMedicationRemindersRoute(req);
      expect(res.status).toBe(200);
      const summary = await res.json();
      expect(summary.success).toBe(true);
      expect(summary.dryRun).toBe(true); // MEDICATION_PUSH_DISPATCH_ENABLED is false by default
    });

    it('logs only aggregate, privacy-safe scheduler execution outcomes', async () => {
      process.env.CRON_SECRET = 'super-secret-cron-token';
      vi.mocked(prisma.user.findMany).mockResolvedValue([]);
      const info = vi.spyOn(console, 'info').mockImplementation(() => {});
      try {
        const res = await cronMedicationRemindersRoute(new Request('http://localhost/api/cron/medication-reminders', {
          method: 'POST',
          headers: { authorization: 'Bearer super-secret-cron-token' },
        }));
        expect(res.status).toBe(200);
        expect(info).toHaveBeenCalledWith('medication_reminder_dispatch', expect.any(String));
        const payload = JSON.parse(info.mock.calls.at(-1)![1] as string);
        expect(payload).toMatchObject({ status: 'ok', dryRun: true, dispatched: 0 });
        expect(Object.keys(payload)).toEqual([
          'status', 'dryRun', 'scannedWarriors', 'occurrencesFound',
          'dispatched', 'failed', 'suppressed',
        ]);
      } finally {
        info.mockRestore();
      }
    });

    it('rejects GET requests with 405 Method Not Allowed (Prompt 03AP Item F)', async () => {
      const res = await cronGetRoute();
      expect(res.status).toBe(405);
      expect(res.headers.get('Allow')).toBe('POST');
      const data = await res.json();
      expect(data.code).toBe('METHOD_NOT_ALLOWED');
    });
  });

  describe('Subscription Key Encryption Hardening (Prompt 03AW)', () => {
    const valid64HexKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    it('accepts valid 64-hexadecimal key (32 bytes)', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = valid64HexKey;
      expect(isSubscriptionEncryptionConfigured()).toBe(true);
      const encrypted = encryptSubscriptionKey('test-secret');
      expect(encrypted).toMatch(/^enc:gcm:/);
      expect(decryptSubscriptionKey(encrypted)).toBe('test-secret');
    });

    it('rejects weak passphrase and removes arbitrary passphrase hashing', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = 'simple-passphrase-not-64-hex';
      expect(isSubscriptionEncryptionConfigured()).toBe(false);
      expect(() => encryptSubscriptionKey('test-secret')).toThrow(
        /PUSH_DATA_ENCRYPTION_KEY is required but not configured or invalid/
      );
    });

    it('rejects 32-character utf-8 string that is not 64 hex characters', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = '12345678901234567890123456789012'; // 32 characters, not 64 hex
      expect(isSubscriptionEncryptionConfigured()).toBe(false);
      expect(() => encryptSubscriptionKey('test-secret')).toThrow(
        /PUSH_DATA_ENCRYPTION_KEY is required but not configured or invalid/
      );
    });

    it('rejects 63-hex and 65-hex characters (must be exactly 64)', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = valid64HexKey.slice(0, 63);
      expect(isSubscriptionEncryptionConfigured()).toBe(false);

      process.env.PUSH_DATA_ENCRYPTION_KEY = valid64HexKey + 'a';
      expect(isSubscriptionEncryptionConfigured()).toBe(false);
    });

    it('rejects 64 characters containing non-hex characters', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = valid64HexKey.slice(0, 63) + 'g'; // 'g' is not hex
      expect(isSubscriptionEncryptionConfigured()).toBe(false);
    });

    it('rejects missing or empty PUSH_DATA_ENCRYPTION_KEY', () => {
      delete process.env.PUSH_DATA_ENCRYPTION_KEY;
      expect(isSubscriptionEncryptionConfigured()).toBe(false);

      process.env.PUSH_DATA_ENCRYPTION_KEY = '   ';
      expect(isSubscriptionEncryptionConfigured()).toBe(false);
    });

    it('strictly requires enc:gcm: format and rejects legacy raw: prefix in decryptSubscriptionKey', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = valid64HexKey;
      expect(() => decryptSubscriptionKey('raw:some-raw-key')).toThrow(
        'Malformed or unencrypted subscription key: only authenticated AES-256-GCM records are accepted'
      );
    });

    it('strictly rejects un-prefixed plaintext in decryptSubscriptionKey', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = valid64HexKey;
      expect(() => decryptSubscriptionKey('unprefixed-plaintext-key')).toThrow(
        'Malformed or unencrypted subscription key: only authenticated AES-256-GCM records are accepted'
      );
      expect(() => decryptSubscriptionKey('')).toThrow(
        'Malformed or unencrypted subscription key: only authenticated AES-256-GCM records are accepted'
      );
    });

    it('rejects malformed enc:gcm records (wrong number of segments)', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = valid64HexKey;
      expect(() => decryptSubscriptionKey('enc:gcm:only:three')).toThrow(
        'Malformed encrypted subscription key format'
      );
    });

    it('fails decryption when PUSH_DATA_ENCRYPTION_KEY is missing during decryptSubscriptionKey', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = valid64HexKey;
      const encrypted = encryptSubscriptionKey('test-secret');

      delete process.env.PUSH_DATA_ENCRYPTION_KEY;
      expect(() => decryptSubscriptionKey(encrypted)).toThrow(
        'Cannot decrypt push subscription key: PUSH_DATA_ENCRYPTION_KEY is required but not configured or invalid'
      );
    });

    it('fails decryption when ciphertext or auth tag has been tampered with', () => {
      process.env.PUSH_DATA_ENCRYPTION_KEY = valid64HexKey;
      const encrypted = encryptSubscriptionKey('test-secret');
      const parts = encrypted.split(':');
      // Tamper with data part
      parts[4] = parts[4].slice(0, -2) + (parts[4].endsWith('00') ? 'ff' : '00');
      const tampered = parts.join(':');

      expect(() => decryptSubscriptionKey(tampered)).toThrow();
    });
  });
});
