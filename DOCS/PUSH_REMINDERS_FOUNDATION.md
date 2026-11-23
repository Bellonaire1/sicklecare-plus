# Secure Background Medication Reminders Foundation — Sickle Care+

## 1. Overview
This document describes the software foundation implemented in **Prompt 03AO / 03AP / 03AU** for privacy-preserving, timezone-aware background medication reminders in the Sickle Care+ Next.js Progressive Web App (PWA).

The architecture allows warriors to receive timely dose reminders even when their mobile phone is locked or the PWA is closed, without compromising patient health privacy or device battery life.

---

## 2. Privacy & Anti-Surveillance Safeguards
In strict adherence to **PRD Section 22/24** and **AGENTS.md Section 3**:

1. **Zero Protected Health Information (PHI) in Push Payloads:**
   - Push notifications **never** contain medication names (e.g., "Hydroxyurea"), dosages (e.g., "500 mg"), patient names, or medical conditions/diagnoses (e.g., "Sickle Cell").
   - Title: strictly fixed as `"Reminder"`.
   - Body: strictly fixed as `"You have a scheduled reminder."`.
   - Tag: `'care-reminder'`.
   - Icon / Badge: Omitted from notification options to prevent exposing SickleCare+ medical iconography or branding on lock screens or system notification shades.
   - Fixed destination URL: strictly restricted to `/dashboard/medications`.
2. **Clinical Deduplication:**
   - Doses are scheduled independently per medication schedule. Deduplication is owned strictly and atomically by `MedicationDeliveryLog` using unique constraint reservation. Approximate timestamp suppression heuristics are disabled because Phase 1 health logs have no scheduled occurrence foreign key.
3. **Mandatory Authenticated Encryption at Rest:**
   - Web Push subscription keys (`p256dh` and `auth`) are strictly encrypted at rest using authenticated AES-256-GCM (`enc:gcm:...`).
   - `PUSH_DATA_ENCRYPTION_KEY` is mandatory on the server and must be strictly 64 hexadecimal characters (32 random bytes). Arbitrary passphrases, weak keys, or fallback hashing mechanisms are completely rejected; missing or invalid keys reject registration requests with HTTP 503 before any database write occurs.
   - Decryption accepts only authenticated AES-256-GCM records (`enc:gcm:...`). Plaintext, `raw:`, or un-prefixed values are strictly rejected without fallback.
4. **SSRF Guard on Web Push Endpoints:**
   - Endpoints are validated against legitimate browser Web Push services (`fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.push.apple.com`, `*.notify.windows.com`, `*.wns.windows.com`).
   - Broad wildcards (e.g. `*.google.com`), raw IP literals, non-443 ports, and local/internal networks are strictly rejected.

---

## 3. Data Models
Three models were added to `prisma/schema.prisma` with an offline SQL migration draft:

### `PushSubscription`
Tracks browser push subscription endpoints and encrypted client public keys for warriors.
- `id`: CUID primary key
- `userId`: Foreign key to `User` (`onDelete: Cascade`)
- `endpoint`: Unique Web Push URL
- `p256dhKey`: Encrypted client public key (`enc:gcm:...`)
- `authKey`: Encrypted client authentication secret (`enc:gcm:...`)
- `userAgent`: Client user-agent string
- `revokedAt`: Timestamp when revoked / unsubscribed / expired (HTTP 410/404)
- Indexes: `@@index([userId])`, `@@unique([endpoint])`

### `ReminderPreference`
Maintains user-controlled opt-in status and confirmed IANA timezone.
- `id`: CUID primary key
- `userId`: Unique foreign key to `User` (`onDelete: Cascade`)
- `enabled`: Boolean opt-in flag (defaults to `false`)
- `timezone`: Confirmed IANA timezone string (nullable, no silent default). Warriors without a confirmed valid IANA timezone are skipped during dispatch.

### `MedicationDeliveryLog`
Guarantees atomic reservation and idempotency per dose occurrence.
- `id`: CUID primary key
- `warriorId`: Foreign key to `User`
- `medicationId`: Foreign key to `Medication`
- `scheduledOccurrenceUtc`: Exact scheduled dose occurrence in UTC
- `subscriptionId`: Non-null foreign key to `PushSubscription` (`onDelete: Cascade`)
- `status`: `'PENDING' | 'DISPATCHED' | 'FAILED' | 'SUPPRESSED'`
  - HTTP 201 gateway acceptance is recorded strictly as `'DISPATCHED'` (gateway transmission confirmed; on-device delivery is not claimed without client ACK).
- `attempts`: Retry counter (capped at 3)
- `lastAttemptAt`: Timestamp of last delivery attempt
- `errorDetails`: Sanitized error reason or HTTP status code
- Unique Constraint: `@@unique([subscriptionId, medicationId, scheduledOccurrenceUtc])`

---

## 4. Timezone & DST-Safe Scheduling
Implemented in `src/lib/notifications/scheduler.ts`:
- **Supported Frequencies (Phase 1):** `DAILY`, `TWICE_DAILY`, `THREE_TIMES_DAILY`.
  - `EVERY_OTHER_DAY`, `WEEKLY`, and `AS_NEEDED` are excluded from background dispatch until explicit schedule semantics are defined.
- **DST Transition Policies:**
  - **Spring-Forward Policy (Gap):** When local time falls in a nonexistent gap (e.g. 02:00 -> 03:00 in New York on 2026-03-08), the scheduler advances to the next valid local time (03:00 EDT). A dose scheduled at 02:30 fires as soon as the clock enters the valid hour, never stepping backward to 01:30.
  - **Fall-Back Policy (Overlap):** When local time occurs twice during autumn fall-back (e.g. 01:00-02:00 in New York on 2026-11-01), the scheduler deterministically generates exactly one occurrence.

---

## 5. Service Worker Lifecycle (`public/sw.js`)
- `push` event:
  - Disallows incoming payload from overriding title, body, or URL.
  - Displays strictly frozen generic notification: `"Reminder"` / `"You have a scheduled reminder."`.
  - Omits icon and badge to prevent brand/condition exposure on locked devices.
- `notificationclick` event:
  - Closes notification.
  - Reuses an existing open window under `/dashboard/medications` or opens `/dashboard/medications`.

---

## 6. API Surface

| Endpoint | Method | Role | Description |
|---|---|---|---|
| `/api/notifications/vapid-public-key` | GET | Authenticated | Returns VAPID public key if both VAPID and encryption keys are configured |
| `/api/notifications/preferences` | GET | WARRIOR | Returns reminder opt-in status and confirmed timezone (or null) |
| `/api/notifications/preferences` | PUT | WARRIOR | Updates reminder opt-in status and confirmed IANA timezone |
| `/api/notifications/push-subscription` | POST | WARRIOR | Registers Web Push subscription with owner-locked conflict semantics and SSRF guards |
| `/api/notifications/push-subscription` | DELETE | WARRIOR | Revokes own Web Push subscription |
| `/api/cron/medication-reminders` | POST | CRON_SECRET | Timing-safe protected cron entry point for background reminder dispatch |
| `/api/cron/medication-reminders` | GET | None | Rejects GET requests with 405 Method Not Allowed (`Allow: POST`) |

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

# Mandatory 32-byte encryption key (strictly 64 hex characters) for authenticated AES-256-GCM subscription key encryption
PUSH_DATA_ENCRYPTION_KEY="..."

# Secret token for authenticating scheduled cron invocations
CRON_SECRET="..."

# Explicit safety switch: defaults to false (DRY RUN mode)
MEDICATION_PUSH_DISPATCH_ENABLED="false"
```
