---
name: offline-sync-and-notification-builder
description: Use for anything in the offline sync layer or the notification layer. Triggers include "offline", "sync", "background sync", "conflict", "push notification", "SMS", "email reminder", "SOS alert", "quiet hours".
---

# Offline Sync & Notification Builder

Builds the local-first sync layer and the notification dispatch layer for Sickle Care+. Laws come from AGENTS.md Section 2 (offline layer, notification channels), `database-schema.md` (append-only sync, conflicts), PRD Section 35 (notifications), Section 40 (sync strategy), and Section 49 (error handling).

Note: there is no job queue or worker-pipeline architecture in this project. This skill governs `/lib/offline` and `/lib/notifications` only.

## Steps

1. Confirm which feature this is. Crisis logging, medication logging, and the Emergency Medical ID must work offline. File uploads must not be assumed offline-capable (`uploads-and-storage.md`).
2. For offline-capable writes, write to local device storage first, then queue for background sync.
3. Sync as an append-only event: never overwrite a row already synced to the server (`database-schema.md`, PRD Section 40).
4. For medication logs, if a conflicting status is logged within the configurable review window, flag the entry `needsReview` and notify the caregiver. Keep both entries (PRD Section 24, `database-schema.md`).
5. Pick the notification channel per PRD Section 35: push is primary for all reminders; SMS is a fallback used only for medication reminders and SOS; email is for non-urgent messages only. Never build WhatsApp — it is out of scope.
6. For SOS specifically: if no connectivity is detected at the moment of trigger, show an explicit on-screen failure message immediately. Never queue it silently (PRD Section 32, Section 49).
7. Create a `SOSEvent` row for every SOS trigger, whether or not delivery succeeds (`database-schema.md`).
8. Respect user-configured quiet hours for all channels except SOS-related alerts, which always override quiet hours (PRD Section 35).

## Code Skeleton

```typescript
async function syncCrisisLog(localEntry: CrisisLogDraft) {
  await writeLocal(localEntry); // always succeeds instantly, no network needed
  await queueForSync(localEntry);
}

async function onSyncFlush(entry: QueuedEntry) {
  // never PATCH/PUT an existing row — always create a new one
  await api.post("/api/crisis-logs", entry);
}

async function triggerSOS(warriorId: string) {
  const online = await checkConnectivity();
  const event = await createSOSEvent(warriorId, { connectivityAtTrigger: online });
  if (!online) {
    showOnScreenMessage("No signal — contacts have not been notified yet. Try calling the emergency number directly.");
    return;
  }
  await dispatch(["push", "sms"], warriorId, event.id);
}
```

## Traps

- Treating file uploads as offline-capable when they are explicitly excluded.
- Overwriting a previously synced row instead of appending a new one.
- Letting a medication conflict silently keep only the latest entry.
- Queuing an SOS alert silently instead of showing an immediate on-screen failure state.
- Building a WhatsApp channel because it seems like an obvious addition.
- Letting a non-SOS notification bypass quiet hours.

## Verify Before Done

- [ ] Offline writes for crisis/medication logging succeed with zero network dependency.
- [ ] Sync never overwrites a previously synced row.
- [ ] Medication conflicts within the review window are flagged `needsReview`, not silently resolved.
- [ ] SOS with no connectivity shows an on-screen message within 1 second and still creates a `SOSEvent`.
- [ ] Quiet hours apply to non-SOS notifications only.
- Write tests for: offline write with no network, sync conflict detection, SOS no-connectivity path, and channel selection per notification type.
