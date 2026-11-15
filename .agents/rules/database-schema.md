---
trigger: glob
---

# Database Schema Rules — Sickle Care+

The Prisma schema is defined in PRD Section 53 and is locked (AGENTS.md Section 2). This file governs how the schema is touched and used, not what it contains — refer to PRD Section 53 for the authoritative model definitions.

## Schema Changes
- All schema changes go through Prisma Migrate as a controlled pipeline step (PRD Section 56). Never run manual SQL DDL against the database.
- Do not rename fields, drop models, remove indexes, or change `onDelete` behavior without the PRD being explicitly updated first.
- Do not add a new top-level model without confirming it belongs to approved MVP scope (AGENTS.md Section 1, Section 3 "Scope").

## Append-Only Enforcement
- `CrisisLog`, `SymptomLog`, `HydrationLog`, and `MedicationLog` are append-only. Never implement an `UPDATE` or overwrite path against a previously synced row in these tables at the API layer.
- Corrections are new rows referencing the original via `correctsId` (or the medication-specific conflict fields). A "fix" is always a new entry, never a mutation of an old one.
- If a medication log conflict occurs within the configurable review window, both entries are retained, the entry is flagged `needsReview`, and the caregiver is notified. Do not resolve the conflict by keeping only the latest write (PRD Section 24).

## Derived Fields
- `CrisisLog.severity` is derived from `painScore` at write time and is never independently settable by any client or API input. If a request attempts to set `severity` directly, reject it.

## Deletion Behavior
- Respect the `onDelete: Restrict` vs `onDelete: Cascade` distinction already defined per relation in PRD Section 53. Health data requiring preservation (crisis logs, symptom logs, lab results, medical records, SOS events) uses `Restrict`; relationship records use `Cascade`. Do not flip these without explicit instruction.
- Account erasure (`DELETE /api/users/me`) must succeed without violating these constraints — implement any necessary soft-delete or archival step rather than forcing a cascade that would silently destroy `Restrict`-protected health data.

## Mandatory Writes
- Any code path where a caregiver or provider reads another user's health data must write a corresponding `AuditLog` row. A read without an audit write is a defect, not an oversight to fix later.
- Any SOS trigger must create a corresponding `SOSEvent` row capturing trigger time, connectivity state, contacts notified, channel, and delivery status (PRD Section 53).