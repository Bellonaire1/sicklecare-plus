# Secure Background Medication Reminders Foundation — Sickle Care+

## 1. Overview
This document describes the software foundation implemented in **Prompt 03AO** for privacy-preserving, timezone-aware background medication reminders in the Sickle Care+ Next.js Progressive Web App (PWA).

The architecture allows warriors to receive timely dose reminders even when their mobile phone is locked or the PWA is closed, without compromising patient health privacy or device battery life.

---

## 2. Privacy & Anti-Surveillance Safeguards
In strict adherence to **PRD Section 22/24** and **AGENTS.md Section 3**:

1. **Zero Protected Health Information (PHI) in Push Payloads:**
   - Push notifications **never** contain medication names (e.g., "Hydroxyurea"), dosages (e.g., "500 mg"), patient names, or medical conditions/diagnoses (e.g., "Sickle Cell").
   - Title defaults to generic: `"Reminder"`.
   - Body defaults to generic: `"You have a scheduled reminder."`.
   - Tag: `'care-reminder'`.
   - Fixed destination URL: strictly restricted to `/dashboard/medications`.
2. **Clinical Suppression:**
   - As mandated by PRD Section 24, doses are **never** suppressed using loose proximity heuristics (e.g., 2 hours). A reminder is sent independently unless an exact scheduled-occurrence match exists.
3. **Key Encryption at Rest:**
   - Web Push subscription keys (`p256dh` and `auth`) are encrypted at rest using AES-256-GCM whenever `PUSH_DATA_ENCRYPTION_KEY` is provided.

---

## 3. Data Models
Three models were added to `prisma/schema.prisma` with an offline SQL migration draft:

### `PushSubscription`
Tracks browser push subscription endpoints and encrypted client public keys for warriors.
- `id`: CUID primary key
- `userId`: Foreign key to `User` (`onDelete: Cascade`)
- `endpoint`: Unique Web Push URL
- `p256dhKey`: Encrypted client public key
- `authKey`: Encrypted client authentication secret
- `userAgent`: Client user-agent string
- `revokedAt`: Timestamp when revoked / unsubscribed / expired (HTTP 410/404)
- Indexes: `@@index([userId])`, `@@unique([endpoint])`

### `ReminderPreference`
Maintains user-controlled opt-in status and validated IANA timezone.
- `id`: CUID primary key
- `userId`: Unique foreign key to `User` (`onDelete: Cascade`)
- `enabled`: Boolean opt-in flag (defaults to `false`)
- `timezone`: Validated IANA timezone string (defaults to `"Africa/Lagos"`)

### `MedicationDeliveryLog`
Guarantees at-most-once delivery and idempotency per dose occurrence.
- `id`: CUID primary key
- `warriorId`: Foreign key to `User`
- `medicationId`: Foreign key to `Medication`
- `scheduledOccurrenceUtc`: Exact scheduled dose occurrence in UTC
- `subscriptionId`: Foreign key to `PushSubscription` (`onDelete: SetNull`)
- `status`: `'PENDING' | 'DELIVERED' | 'FAILED' | 'SUPPRESSED'`
- `attempts`: Retry counter (capped at 3)
- `lastAttemptAt`: Timestamp of last delivery attempt
- `errorDetails`: Sanitized error reason or HTTP status code
- Unique Constraint: `@@unique([subscriptionId, medicationId, scheduledOccurrenceUtc])`

---

## 4. Timezone & DST-Safe Scheduling
Implemented in `src/lib/notifications/scheduler.ts`:
- **Supported Frequencies (Phase 1):** `DAILY`, `TWICE_DAILY`, `THREE_TIMES_DAILY`.
  - `EVERY_OTHER_DAY`, `WEEKLY`, and `AS_NEEDED` are excluded from background dispatch until explicit schedule semantics are defined.
- **DST & Offset Computation:**
  - Converts local time `(year, month, day, hour, minute)` to UTC using iterative offset refinement with standard Node/browser `Intl.DateTimeFormat`.
  - Safely handles daylight saving transitions (e.g., GMT to BST in London, EST to EDT in New York) and midnight crossovers.

---

## 5. Service Worker Lifecycle (`public/sw.js`)
- `push` event:
  - Extracts payload data safely.
  - Enforces generic fallback if payload is missing or malformed.
  - Sanitizes title against accidental brand leaking.
  - Calls `self.registration.showNotification(title, options)`.
- `notificationclick` event:
  - Closes notification.
  - Reuses an existing open window under `/dashboard/medications` or opens a new tab.

---

## 6. API Surface

| Endpoint | Method | Role | Description |
|---|---|---|---|
| `/api/notifications/vapid-public-key` | GET | Authenticated | Returns VAPID public key if configured |
| `/api/notifications/preferences` | GET | WARRIOR | Returns reminder opt-in status and timezone |
| `/api/notifications/preferences` | PUT | WARRIOR | Updates reminder opt-in status and validated IANA timezone |
| `/api/notifications/push-subscription` | POST | WARRIOR | Registers or updates a Web Push subscription |
| `/api/notifications/push-subscription` | DELETE | WARRIOR | Revokes own Web Push subscription |
| `/api/cron/medication-reminders` | POST/GET | CRON_SECRET | Protected cron entry point to trigger background dispatch |

---

## 7. Environment Configuration
The following variables govern the push notification system:

```env
# Public VAPID key distributed to browsers
NEXT_PUBLIC_VAPID_PUBLIC_KEY="BNcRdre..."

# Private VAPID key used for signing push requests
VAPID_PRIVATE_KEY="..."

# VAPID Subject (mailto or URL)
VAPID_SUBJECT="mailto:reminders@sicklecare.app"

# Optional 32-byte / 64-hex key for AES-256-GCM subscription key encryption
PUSH_DATA_ENCRYPTION_KEY="..."

# Secret token for authenticating scheduled cron invocations
CRON_SECRET="..."

# Explicit safety switch: defaults to false (DRY RUN mode)
MEDICATION_PUSH_DISPATCH_ENABLED="false"
```
