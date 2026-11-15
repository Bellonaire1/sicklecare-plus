---
name: cloud-object-storage-handler
description: Use for anything where files move or are removed. Triggers include "upload", "signed URL", "storage key", "file", "lab result photo", "medical record", "delete account", "delete a record".
---

# Cloud Object Storage Handler

Builds file upload, sharing, and deletion logic for Sickle Care+. Laws come from `uploads-and-storage.md`, `database-schema.md` (deletion behavior), `security.md` (encryption, consent), and PRD Sections 30 and 31.

## Steps

1. Store documents, images, and lab uploads in cloud object storage only. Never store binary file data in PostgreSQL (`uploads-and-storage.md`).
2. The database row stores a `fileUrl` reference only, never the file itself.
3. Lab results and medical records are added by manual entry or direct upload only. Do not build an automated OCR or auto-parsing pipeline unless explicitly requested (`uploads-and-storage.md`).
4. Any sharing of a medical record with a provider uses a time-limited access link. Never generate a permanent or unrestricted link (`uploads-and-storage.md`).
5. Every access through a shared link still requires the consent-grant check defined in `security.md`. A link never bypasses consent.
6. Do not assume uploads work offline. They are not part of the offline-first feature set — only crisis logging, medication logging, and the Emergency Medical ID are (`uploads-and-storage.md`).
7. On deletion — whether a single record or full account erasure — delete the database row and the stored object together. Never delete one without the other.
8. Respect `onDelete: Restrict` on `MedicalRecord` and `LabResult` (`database-schema.md`). If a `Restrict`-protected row can't be removed outright, handle it explicitly (archive or hold) rather than forcing a cascade.
9. Apply field-level encryption to medical ID and lab result fields, per the blanket rule in `security.md`.

## Code Skeleton

```typescript
async function uploadMedicalRecord(file: File, warriorId: string) {
  const objectKey = await storeInObjectStorage(file); // cloud storage, never DB binary
  return db.medicalRecord.create({
    data: { warriorId, fileUrl: objectKey, title: file.name, category: "lab-result" },
  });
}

async function createShareLink(recordId: string, providerId: string) {
  await requireActiveConsentGrant(providerId, recordId); // security.md — never skip
  return generateTimeLimitedLink(recordId, { expiresInHours: 48 });
}

async function deleteMedicalRecord(recordId: string) {
  const record = await db.medicalRecord.findUniqueOrThrow({ where: { id: recordId } });
  await deleteFromObjectStorage(record.fileUrl); // paired deletion — never skip either side
  await db.medicalRecord.delete({ where: { id: recordId } });
}
```

## Traps

- Storing file bytes directly in a Postgres column.
- Building an OCR pipeline to auto-read lab values because it seems helpful.
- Generating a permanent share link instead of a time-limited one.
- Letting a share link work without checking for an active consent grant.
- Deleting the database row but leaving the object in storage, or vice versa.
- Assuming an upload can be queued and completed offline.

## Verify Before Done

- [ ] Database rows store `fileUrl` only, never binary data.
- [ ] No automated document-parsing pipeline was added.
- [ ] Share links expire and are checked against an active consent grant on every access.
- [ ] Deletion removes both the database row and the storage object together.
- [ ] `Restrict`-protected records are handled explicitly on account erasure, not force-cascaded.
- Write tests for: fileUrl-only storage, share-link expiry, consent check on a shared link, and paired deletion on both single-record delete and full account erasure.