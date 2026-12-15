import * as webpush from 'web-push';
import { prisma } from '@/lib/db';
import {
  getVapidConfig,
  isPushDispatchEnabled,
  decryptSubscriptionKey,
} from './vapid';
import {
  getOccurrencesInWindow,
  isValidIanaTimezone,
} from './scheduler';

export type PushNotificationSender = (
  subscription: webpush.PushSubscription,
  payload: string,
  options?: webpush.RequestOptions
) => Promise<webpush.SendResult>;

export interface DispatchSummary {
  success: boolean;
  dryRun: boolean;
  scannedWarriors: number;
  skippedMissingTimezone: number;
  occurrencesFound: number;
  dispatched: number;
  failed: number;
  suppressed: number;
  skippedAlreadyDispatched: number;
  errors: string[];
}

// A 15-minute schedule with up to 15 minutes of jitter needs a bounded
// catch-up window, plus a small margin. This is a delivery limit, not a dose instruction.
export const DEFAULT_REMINDER_LOOKBACK_MINUTES = 35;

export interface DispatchOptions {
  now?: Date;
  windowMinutes?: number;
  sender?: PushNotificationSender;
  forceDispatch?: boolean;
}

/**
 * Standard privacy-safe medication reminder notification payload.
 * STRICT PRIVACY REQUIREMENT:
 * Zero medication names, zero dosages, zero patient names, zero diagnoses.
 */
export const GENERIC_REMINDER_PAYLOAD = JSON.stringify({
  title: 'Reminder',
  body: 'You have a scheduled reminder.',
  tag: 'care-reminder',
  data: {
    url: '/dashboard/medications',
  },
});

/**
 * Default web-push sender implementation.
 */
const defaultPushSender: PushNotificationSender = async (subscription, payload, options) => {
  const config = getVapidConfig();
  if (!config) {
    throw new Error('VAPID credentials not configured');
  }

  return webpush.sendNotification(subscription, payload, {
    vapidDetails: {
      subject: config.subject,
      publicKey: config.publicKey,
      privateKey: config.privateKey,
    },
    ...options,
  });
};

/**
 * Runs the medication reminder dispatch engine for all active warrior subscriptions.
 * Enforces atomic delivery deduplication (Item E), timezone confirmation (Item C),
 * and disallows approximate heuristic suppression (Item B).
 */
export async function runMedicationReminderDispatch(
  options?: DispatchOptions
): Promise<DispatchSummary> {
  const now = options?.now || new Date();
  const windowMinutes = options?.windowMinutes ?? DEFAULT_REMINDER_LOOKBACK_MINUTES;
  const isDryRun = options?.forceDispatch ? false : !isPushDispatchEnabled();
  const pushSender = options?.sender || defaultPushSender;

  const windowStart = new Date(now.getTime() - windowMinutes * 60 * 1000);
  // Never dispatch a reminder before its scheduled occurrence.
  const windowEnd = now;

  const summary: DispatchSummary = {
    success: true,
    dryRun: isDryRun,
    scannedWarriors: 0,
    skippedMissingTimezone: 0,
    occurrencesFound: 0,
    dispatched: 0,
    failed: 0,
    suppressed: 0,
    skippedAlreadyDispatched: 0,
    errors: [],
  };

  // Find all warriors with enabled reminder preferences and active subscriptions
  const warriors = await prisma.user.findMany({
    where: {
      role: 'WARRIOR',
      reminderPreference: {
        enabled: true,
      },
      pushSubscriptions: {
        some: {
          revokedAt: null,
        },
      },
    },
    include: {
      reminderPreference: true,
      pushSubscriptions: {
        where: {
          revokedAt: null,
        },
      },
      medications: {
        where: {
          deletedAt: null,
        },
      },
    },
  });

  summary.scannedWarriors = warriors.length;

  for (const warrior of warriors) {
    // Timezone safety (Prompt 03AP Item C):
    // Require an explicitly confirmed IANA timezone before a Warrior is eligible for dispatch.
    // If timezone is missing or invalid, do NOT silently default to Africa/Lagos.
    const warriorTz = warrior.reminderPreference?.timezone;
    if (!warriorTz || !isValidIanaTimezone(warriorTz)) {
      summary.skippedMissingTimezone++;
      continue;
    }

    const timezone = warriorTz;

    for (const medication of warrior.medications) {
      const occurrences = getOccurrencesInWindow(
        medication,
        timezone,
        windowStart,
        windowEnd
      );

      for (const occurrenceUtc of occurrences) {
        summary.occurrencesFound++;

        // For each active push subscription of this warrior
        for (const subscription of warrior.pushSubscriptions) {
          // Dry-run mode: perform zero database mutations and zero sends
          if (isDryRun) {
            continue;
          }

          // Atomic reservation (Prompt 03AP Item E):
          // Eliminate check-then-write race (findUnique then upsert).
          // Attempt atomic insertion with initial status PENDING.
          let deliveryRecord: { id: string; status: string; attempts: number } | null = null;

          try {
            deliveryRecord = await prisma.medicationDeliveryLog.create({
              data: {
                warriorId: warrior.id,
                medicationId: medication.id,
                subscriptionId: subscription.id,
                scheduledOccurrenceUtc: occurrenceUtc,
                status: 'PENDING',
                attempts: 1,
                lastAttemptAt: now,
              },
              select: {
                id: true,
                status: true,
                attempts: true,
              },
            });
          } catch (err: unknown) {
            const isP2002 = (err as { code?: string })?.code === 'P2002';
            if (!isP2002) {
              throw err;
            }

            // P2002 indicates another worker or earlier run created the reservation record
            const existing = await prisma.medicationDeliveryLog.findUnique({
              where: {
                subscriptionId_medicationId_scheduledOccurrenceUtc: {
                  subscriptionId: subscription.id,
                  medicationId: medication.id,
                  scheduledOccurrenceUtc: occurrenceUtc,
                },
              },
            });

            if (!existing) {
              continue;
            }

            if (existing.status === 'DISPATCHED' || existing.status === 'DELIVERED') {
              summary.skippedAlreadyDispatched++;
              continue;
            }

            // If another worker holds a fresh PENDING lease (< 5 minutes ago), back off
            const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
            if (
              existing.status === 'PENDING' &&
              existing.lastAttemptAt &&
              existing.lastAttemptAt > fiveMinutesAgo
            ) {
              continue;
            }

            // Retries bounded at 3 attempts
            if (existing.attempts >= 3) {
              continue;
            }

            // Attempt to atomically claim the retry lease
            const updated = await prisma.medicationDeliveryLog.updateMany({
              where: {
                id: existing.id,
                attempts: existing.attempts,
                status: { in: ['PENDING', 'FAILED'] },
              },
              data: {
                status: 'PENDING',
                attempts: { increment: 1 },
                lastAttemptAt: now,
              },
            });

            if (updated.count === 0) {
              // Another concurrent worker claimed the lease first
              continue;
            }

            deliveryRecord = {
              id: existing.id,
              status: 'PENDING',
              attempts: existing.attempts + 1,
            };
          }

          if (!deliveryRecord) {
            continue;
          }

          try {
            const p256dh = decryptSubscriptionKey(subscription.p256dhKey);
            const auth = decryptSubscriptionKey(subscription.authKey);

            const pushSub: webpush.PushSubscription = {
              endpoint: subscription.endpoint,
              keys: {
                p256dh,
                auth,
              },
            };

            // Bound push-service retention by the remaining eligibility window.
            // Do not queue an old reminder for delivery hours or days later.
            const ttlSeconds = Math.max(0, Math.floor((occurrenceUtc.getTime() + windowMinutes * 60 * 1000 - now.getTime()) / 1000));
            await pushSender(pushSub, GENERIC_REMINDER_PAYLOAD, { TTL: ttlSeconds });

            // Delivery Honesty (Prompt 03AU):
            // Gateway acceptance (HTTP 201) indicates message was accepted by the remote
            // push service for routing. It does NOT confirm on-device display without client ACK.
            // Recorded strictly as DISPATCHED.
            await prisma.medicationDeliveryLog.update({
              where: { id: deliveryRecord.id },
              data: {
                status: 'DISPATCHED',
                lastAttemptAt: new Date(),
                errorDetails: null,
              },
            });

            summary.dispatched++;
          } catch (err: unknown) {
            summary.failed++;
            const errorMessage = err instanceof Error ? err.message : String(err);
            const statusCode = (err as { statusCode?: number })?.statusCode;

            // Handle 410 Gone or 404 Not Found: subscription is expired or unregistered
            if (statusCode === 410 || statusCode === 404) {
              await prisma.pushSubscription.update({
                where: { id: subscription.id },
                data: { revokedAt: new Date() },
              });

              await prisma.medicationDeliveryLog.update({
                where: { id: deliveryRecord.id },
                data: {
                  status: 'FAILED',
                  errorDetails: `Subscription expired (${statusCode})`,
                },
              });
            } else {
              await prisma.medicationDeliveryLog.update({
                where: { id: deliveryRecord.id },
                data: {
                  status: 'FAILED',
                  errorDetails: errorMessage,
                },
              });
            }

            summary.errors.push(`Subscription ${subscription.id}: ${errorMessage}`);
          }
        }
      }
    }
  }

  summary.success = summary.failed === 0;
  return summary;
}
