---
trigger: always_on
---

# Uploads & Storage Rules — Sickle Care+

## Storage Location
- Documents, images, and lab file uploads are stored in cloud object storage, never as binary data in PostgreSQL (PRD Sections 30, 31, 39, 51). Database records store a `fileUrl` reference only.
- Encryption requirements for stored data follow the blanket rule in `security.md` — this file does not restate them.

## Medical Records and Lab Results
- Lab results and medical records are added via manual entry or direct file upload only (PRD Sections 30, 31). Do not build an automated ingestion pipeline (e.g., OCR-based auto-parsing of uploaded documents) unless explicitly requested — this would be scope beyond what's specified for the MVP.
- Educational tooltips on lab markers are informational only and must not be framed as an interpretation of the specific uploaded result (PRD Section 30, and AI safety rules in AGENTS.md Section 3).

## Sharing with Providers
- Medical records may be shared with a provider only via a time-limited access link (PRD Section 31). Do not implement permanent or unrestricted file-sharing links.
- Any provider access to a shared file must still satisfy the consent-grant check defined in `security.md` — a sharing link does not bypass consent requirements.

## Uploads and Offline Behavior
- File uploads (documents, lab images) are not part of the offline-first feature set (AGENTS.md Section 2 — offline layer covers crisis logging, medication logging, and Emergency Medical ID only). Do not assume uploads must work without connectivity unless this is explicitly extended in the PRD.