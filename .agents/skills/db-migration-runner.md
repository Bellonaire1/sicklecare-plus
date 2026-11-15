---
name: db-migration-runner
description: Use for any change to schema.prisma, any task mentioning migration, schema, a new field, a new table, or a new thing to store. Triggers include "migration", "schema", "add a field", "new model", "store this data".
---

# DB Migration Runner

Runs safe schema changes for Sickle Care+. Laws come from `database-schema.md`, PRD Section 53 (schema), Section 54 (schema explanation), and Section 56 (deployment).

## Steps

1. Read `database-schema.md` fully before touching `schema.prisma`.
2. Confirm the change belongs to approved Phase 1 (MVP) scope. Check AGENTS.md Section 1 and Section 3 "Scope." If unsure, stop and ask.
3. Never write manual SQL DDL. All changes go through Prisma Migrate (`database-schema.md`, PRD Section 56).
4. If the table is `CrisisLog`, `SymptomLog`, `HydrationLog`, or `MedicationLog`, only add columns or new append-only tables. Never add a migration that enables `UPDATE` on existing rows.
5. Set `onDelete` correctly on every new relation: `Restrict` for health data that must be preserved (crisis logs, symptom logs, lab results, medical records, SOS events), `Cascade` for relationship records (caregiver links, consent grants).
6. If touching `CrisisLog`, confirm `severity` stays derived from `painScore` at write time. Never make it a directly settable column.
7. If the new field or table involves one user reading another user's data, add the write path to `AuditLog`.
8. If the new field or table is SOS-related, add the write path to `SOSEvent`.
9. Generate the migration with Prisma Migrate. Run it as a controlled pipeline step, not automatically on boot (PRD Section 56).
10. Confirm `DELETE /api/users/me` still completes without violating any `Restrict` constraint you just added.

## Code Skeleton

```prisma
model ExampleLog {
  id         String   @id @default(cuid())
  warrior    User     @relation(fields: [warriorId], references: [id], onDelete: Restrict)
  warriorId  String
  correctsId String?
  loggedAt   DateTime
  createdAt  DateTime @default(now())

  @@index([warriorId, loggedAt])
}
```

```bash
npx prisma migrate dev --name add_example_log
```

## Traps

- Writing an `UPDATE` query against an append-only table instead of a new row with `correctsId`.
- Flipping `onDelete` to `Cascade` on health data because it's "simpler."
- Adding a field to set `severity` directly on `CrisisLog`.
- Forgetting the `AuditLog` write path on a new cross-user read.
- Running raw SQL instead of Prisma Migrate.

## Verify Before Done

- [ ] Schema compiles and migration generated via Prisma Migrate.
- [ ] Append-only tables have no update path at the API layer.
- [ ] `onDelete` matches the Restrict/Cascade rule for the data type.
- [ ] `severity` still derives from `painScore`.
- [ ] New cross-user reads write to `AuditLog`; new SOS triggers write to `SOSEvent`.
- Write tests for: migration applies cleanly, append-only violation is rejected, cascade/restrict deletion behavior, and account erasure still succeeds.