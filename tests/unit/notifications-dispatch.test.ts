// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  runMedicationReminderDispatch,
  GENERIC_REMINDER_PAYLOAD,
} from '@/lib/notifications/dispatch';
import { encryptSubscriptionKey } from '@/lib/notifications/vapid';
import { prisma } from '@/lib/db';

vi.mock('@/lib/db', () => ({
  prisma: {
    user: {
      findMany: vi.fn(),
    },
    pushSubscription: {
      update: vi.fn(),
    },
    medicationDeliveryLog: {
      create: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
    },
  },
}));

describe('Medication Reminder Dispatch Engine (Prompt 03AO / 03AP)', () => {
  const TEST_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.PUSH_DATA_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;

  const mockOccurrenceUtc = new Date('2026-11-23T07:00:00.000Z'); // 08:00 in Africa/Lagos

  const sampleWarrior = {
    id: 'warrior-1',
    role: 'WARRIOR',
    reminderPreference: {
      enabled: true,
      timezone: 'Africa/Lagos',
    },
    pushSubscriptions: [
      {
        id: 'sub-1',
        endpoint: 'https://push.example.com/sub/1',
        p256dhKey: encryptSubscriptionKey('test-p256dh'),
        authKey: encryptSubscriptionKey('test-auth'),
        userAgent: 'Android',
        revokedAt: null,
      },
    ],
    medications: [
      {
        id: 'med-hydroxyurea',
        name: 'Hydroxyurea',
        dosage: '500 mg',
        frequency: 'DAILY',
        timesOfDay: '08:00',
        deletedAt: null,
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PUSH_DATA_ENCRYPTION_KEY = TEST_ENCRYPTION_KEY;
    delete process.env.MEDICATION_PUSH_DISPATCH_ENABLED;
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });

  it('runs in DRY RUN mode by default when MEDICATION_PUSH_DISPATCH_ENABLED is not true (zero mutations)', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([sampleWarrior as any]);
    const mockSender = vi.fn();

    const summary = await runMedicationReminderDispatch({
      now: mockOccurrenceUtc,
      sender: mockSender,
    });

    expect(summary.success).toBe(true);
    expect(summary.dryRun).toBe(true);
    expect(summary.occurrencesFound).toBe(1);
    expect(mockSender).not.toHaveBeenCalled();
    expect(prisma.medicationDeliveryLog.create).not.toHaveBeenCalled();
  });

  it('catches a delayed occurrence within the bounded 35-minute window', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([sampleWarrior as any]);
    const summary = await runMedicationReminderDispatch({ now: new Date('2026-11-23T07:29:00.000Z') });
    expect(summary.occurrencesFound).toBe(1);
    expect(summary.dryRun).toBe(true);
    expect(prisma.medicationDeliveryLog.create).not.toHaveBeenCalled();
  });

  it('does not dispatch future or stale occurrences', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([sampleWarrior as any]);
    const sender = vi.fn();
    for (const now of ['2026-11-23T06:57:00.000Z', '2026-11-23T07:36:00.000Z']) {
      const summary = await runMedicationReminderDispatch({ now: new Date(now), sender, forceDispatch: true });
      expect(summary.occurrencesFound).toBe(0);
    }
    expect(sender).not.toHaveBeenCalled();
    expect(prisma.medicationDeliveryLog.create).not.toHaveBeenCalled();
  });

  it('limits gateway TTL to the remaining reminder window', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([sampleWarrior as any]);
    vi.mocked(prisma.medicationDeliveryLog.create).mockResolvedValue({
      id: 'deliv-late', status: 'PENDING', attempts: 1,
    } as any);
    const sender = vi.fn().mockResolvedValue({ statusCode: 201 });
    const summary = await runMedicationReminderDispatch({
      now: new Date('2026-11-23T07:29:00.000Z'), sender, forceDispatch: true,
    });
    expect(summary.dispatched).toBe(1);
    expect(sender).toHaveBeenCalledWith(expect.any(Object), GENERIC_REMINDER_PAYLOAD, { TTL: 360 });
  });

  it('skips warriors who have missing or unconfirmed IANA timezones (Prompt 03AP Item C)', async () => {
    const warriorMissingTz = {
      ...sampleWarrior,
      id: 'warrior-no-tz',
      reminderPreference: {
        enabled: true,
        timezone: null, // No confirmed timezone
      },
    };

    vi.mocked(prisma.user.findMany).mockResolvedValue([warriorMissingTz as any]);
    const mockSender = vi.fn();

    const summary = await runMedicationReminderDispatch({
      now: mockOccurrenceUtc,
      sender: mockSender,
      forceDispatch: true,
    });

    expect(summary.scannedWarriors).toBe(1);
    expect(summary.skippedMissingTimezone).toBe(1);
    expect(summary.occurrencesFound).toBe(0);
    expect(mockSender).not.toHaveBeenCalled();
    expect(prisma.medicationDeliveryLog.create).not.toHaveBeenCalled();
  });

  it('executes push dispatch and records DISPATCHED status upon push gateway acceptance (Prompt 03AP Item E)', async () => {
    process.env.MEDICATION_PUSH_DISPATCH_ENABLED = 'true';
    process.env.VAPID_PUBLIC_KEY = 'test-pub';
    process.env.VAPID_PRIVATE_KEY = 'test-priv';

    vi.mocked(prisma.user.findMany).mockResolvedValue([sampleWarrior as any]);
    vi.mocked(prisma.medicationDeliveryLog.create).mockResolvedValue({
      id: 'deliv-1',
      status: 'PENDING',
      attempts: 1,
    } as any);

    const mockSender = vi.fn().mockResolvedValue({ statusCode: 201 });

    const summary = await runMedicationReminderDispatch({
      now: mockOccurrenceUtc,
      sender: mockSender,
      forceDispatch: true,
    });

    expect(summary.success).toBe(true);
    expect(summary.dryRun).toBe(false);
    expect(summary.dispatched).toBe(1);
    expect((summary as any).delivered).toBeUndefined(); // Delivery honesty: never equate gateway transmission with device delivery

    // Verify sender was called with subscription and generic payload
    expect(mockSender).toHaveBeenCalledTimes(1);
    const [subArg, payloadArg] = mockSender.mock.calls[0];
    expect(subArg.endpoint).toBe('https://push.example.com/sub/1');
    expect(subArg.keys.p256dh).toBe('test-p256dh');
    expect(subArg.keys.auth).toBe('test-auth');

    // Strict privacy verification: zero medication names, dosages, or diagnoses in payload
    expect(payloadArg).toBe(GENERIC_REMINDER_PAYLOAD);
    expect(payloadArg).not.toContain('Hydroxyurea');
    expect(payloadArg).not.toContain('500 mg');
    expect(payloadArg).not.toContain('Sickle');

    // Verify delivery record updated to DISPATCHED (not DELIVERED)
    expect(prisma.medicationDeliveryLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'deliv-1' },
        data: expect.objectContaining({ status: 'DISPATCHED' }),
      })
    );
  });

  it('handles concurrent duplicate dispatch atomically via P2002 conflict (Prompt 03AP Item E)', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([sampleWarrior as any]);

    // First attempt throws P2002 unique constraint error
    const p2002Error = new Error('Unique constraint failed');
    (p2002Error as any).code = 'P2002';
    vi.mocked(prisma.medicationDeliveryLog.create).mockRejectedValue(p2002Error);

    // Existing record found with DISPATCHED status
    vi.mocked(prisma.medicationDeliveryLog.findUnique).mockResolvedValue({
      id: 'deliv-prior',
      status: 'DISPATCHED',
      attempts: 1,
      lastAttemptAt: new Date(),
    } as any);

    const mockSender = vi.fn();

    const summary = await runMedicationReminderDispatch({
      now: mockOccurrenceUtc,
      sender: mockSender,
      forceDispatch: true,
    });

    expect(summary.skippedAlreadyDispatched).toBe(1);
    expect(summary.dispatched).toBe(0);
    expect(mockSender).not.toHaveBeenCalled();
  });

  it('revokes subscription when push service returns HTTP 410 Gone (expired subscription)', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([sampleWarrior as any]);
    vi.mocked(prisma.medicationDeliveryLog.create).mockResolvedValue({
      id: 'deliv-expired',
      status: 'PENDING',
      attempts: 1,
    } as any);

    const goneError = new Error('Subscription expired');
    (goneError as any).statusCode = 410;
    const mockSender = vi.fn().mockRejectedValue(goneError);

    const summary = await runMedicationReminderDispatch({
      now: mockOccurrenceUtc,
      sender: mockSender,
      forceDispatch: true,
    });

    expect(summary.failed).toBe(1);
    expect(summary.success).toBe(false);
    expect(prisma.pushSubscription.update).toHaveBeenCalledWith({
      where: { id: 'sub-1' },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('does NOT suppress dispatch when dose is logged because deduplication is owned strictly by delivery log (Prompt 03AP Item B)', async () => {
    // In Phase 1, reminders are dispatched independently without approximate heuristics
    vi.mocked(prisma.user.findMany).mockResolvedValue([sampleWarrior as any]);
    vi.mocked(prisma.medicationDeliveryLog.create).mockResolvedValue({
      id: 'deliv-independent',
      status: 'PENDING',
      attempts: 1,
    } as any);

    const mockSender = vi.fn().mockResolvedValue({ statusCode: 201 });

    const summary = await runMedicationReminderDispatch({
      now: mockOccurrenceUtc,
      sender: mockSender,
      forceDispatch: true,
    });

    expect(summary.dispatched).toBe(1);
    expect(mockSender).toHaveBeenCalledTimes(1);
  });
});
