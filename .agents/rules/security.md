---
trigger: always_on
---

# Security Rules — Sickle Care+

## Access Control
- A caregiver or provider may access a specific warrior's data only if an active `CaregiverLink` or `ConsentGrant` record exists. This is checked on every relevant API call — never cached at login and assumed valid for the session (PRD Section 43).
- Provider access to the dashboard requires an explicit, time-limited consent grant. Do not implement standing or indefinite provider access by default (PRD Section 34).
- Role-based authorization (`WARRIOR`, `CAREGIVER`, `PROVIDER`) is enforced at the API layer, not only in the UI. A hidden button is not access control.

## Encryption
- All data is encrypted in transit (TLS) and at rest.
- Medical ID and lab result fields require field-level encryption, not just database-level encryption (PRD Section 44).

## Audit Logging
- Every instance of a caregiver or provider accessing another user's health data is written to the `AuditLog` model. A cross-user read without a corresponding audit write is a defect (PRD Section 44, database-schema.md).

## Minor / Pediatric Consent
- For any account flagged as a minor, the account is guardian-controlled by default, with guardian consent required before data collection or third-party sharing (PRD Section 33).
- Do not hardcode a specific age-of-majority threshold (e.g., 18) as the trigger for the consent-transfer flow. This value is an explicitly open legal question pending confirmation against Nigeria's Data Protection Act (PRD Section 59). If a build task requires this value to proceed, stop and ask rather than defaulting to a number.

## Data Rights
- Users can export their full data and erase their account, subject to legal retention holds (PRD Sections 18, 42).
- Account erasure must respect the schema's `onDelete` rules — see database-schema.md. Do not implement erasure in a way that silently destroys `Restrict`-protected health data without proper handling.
- AI chat logs are retained minimally, with user-facing deletion controls (PRD Section 44).

## Cryptographic Randomness
- Verification codes and security tokens must NEVER be generated using `Math.random()` or `crypto.randomInt()`. Always use `crypto.randomBytes(32)`.

## Compliance
- Breach notification procedures and timelines follow NDPR requirements; the specific timeline is confirmed with legal counsel before launch, not assumed by the coding agent (PRD Section 45).
- Analytics and reporting are aggregate and de-identified only. No analytics vendor receives raw health log content (PRD Section 50).