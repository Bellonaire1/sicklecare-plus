# AGENTS.md — Sickle Care+

## 1. What Is This Project

Sickle Care+ is an AI-assisted digital health platform for managing sickle cell disease. It serves three user roles: **Warriors** (people living with sickle cell disease), **Caregivers** (parents, guardians, family members), and **Providers** (doctors, nurses, hematologists, clinics). The platform supports crisis prevention (pain, symptom, hydration, trigger logging), care coordination (medications, appointments, records, labs), emergency response (SOS and offline Emergency Medical ID), and non-diagnostic AI-assisted education.

You are currently building **Phase 1 (MVP)** only, as defined in PRD Section 60: authentication, append-only crisis/symptom/hydration logging, medication reminders, emergency contacts + SOS + Medical ID with degraded-state handling, basic AI Q&A with tiered escalation guardrails, and data export/erasure endpoints. Nothing outside Phase 1 scope is to be built unless explicitly instructed.

**The uploaded Sickle Care+ PRD (Version 2.0) is the single source of truth.** This file does not replace it — it governs how you behave while implementing it. Where this file and the PRD ever conflict, stop and ask; do not silently pick one.

---

## 2. What Is Locked

The following decisions are approved and final. Do not replace, swap, "improve," refactor to a different pattern, or introduce an alternative library or service for any of these unless the PRD is explicitly changed by the product owner.

- **Frontend:** Next.js with TypeScript. No other frontend framework.
- **Backend:** Next.js API Routes, REST style. Do not introduce GraphQL, tRPC, or a separate backend service.
- **Architecture:** Modular monolith. Do not split into microservices. The only pre-approved future extraction candidates are the AI proxy service and the notification dispatch service (PRD Section 4) — and even these are not to be extracted now, only designed so extraction remains possible later.
- **Database:** PostgreSQL, accessed exclusively through Prisma ORM. No raw SQL query builders, no alternate ORM.
- **Schema:** The Prisma schema in PRD Section 53 (`User`, `CaregiverLink`, `ConsentGrant`, `CrisisLog`, `SymptomLog`, `HydrationLog`, `Medication`, `MedicationLog`, `Appointment`, `LabResult`, `MedicalRecord`, `EmergencyContact`, `MedicalId`, `SOSEvent`, `AuditLog`) is locked. Do not rename fields, drop models, remove indexes, or change `onDelete` behavior without explicit instruction.
- **Authentication:** Email/password and Google OAuth only. No other identity provider.
- **File storage:** Cloud object storage for documents, images, and lab uploads. Do not store binary files in the database.
- **Deployment:** Vercel, with environment-based configuration (staging, production).
- **Offline layer:** Client-side local-first storage (e.g., IndexedDB) for crisis logging, medication logging, and Emergency Medical ID. Do not make these features network-dependent.
- **AI infrastructure:** A hosted LLM API accessed only through a secure backend proxy. The client must never hold or transmit an AI API credential directly.
- **Notification channels:** Push (primary), SMS (critical fallback for medication reminders and SOS), email (non-urgent). WhatsApp integration is explicitly out of scope for V1 (PRD Section 35) — do not implement it.
- **Data model pattern:** All health logs (crisis, symptom, hydration, medication) are append-only event logs. Corrections are new rows referencing the original via a `correctsId`-style field. Overwriting or deleting a prior health log entry to "fix" it is prohibited by design, not just by convention.
- **API surface:** The endpoint list in PRD Section 42 (including the `DELETE`, export, and correction endpoints) defines the required routes. Do not remove any of them and do not add unrelated routes without instruction.
- **Accessibility standard:** WCAG 2.2 AA, using Material Design 3 tokens as CSS variables, with Deep Teal Blue primary / Warm Amber Gold secondary / Soft Lavender Purple tertiary as the locked color system.

---

## 3. What Must Never Happen

Breaking any rule in this section means the implementation has failed, even if the application builds successfully, passes its own tests, and looks correct in a demo.

### AI Safety
- The AI assistant must never diagnose a condition, interpret a specific user's results as a clinical conclusion, or recommend a medication change or dosage. (PRD Section 22)
- Every AI response involving health interpretation must include the disclaimer that this is educational information, not medical advice, and that the user should contact their care team. (PRD Section 22)
- The AI escalation logic must always use the three-branch model: high-confidence emergency language surfaces SOS immediately; ambiguous or uncertain distress signals must never be silently answered as routine education — they must trigger a soft check-in prompt; only clearly educational messages get a standard answer. Do not collapse this back into a binary keyword check. (PRD Section 22)
- AI-generated insights must be phrased as correlational observations only ("may be associated with"), never as causal conclusions ("is caused by"). (PRD Section 36)

### Patient Safety and Data Integrity
- Medication schedules and dosages must never be auto-adjusted by the system. All changes are manual, by the warrior or caregiver. (PRD Section 24)
- If a warrior and caregiver log conflicting medication statuses within the configurable review window, both entries must be retained, the entry must be flagged `needsReview`, and the caregiver must be notified. Never silently keep only the most recent action. (PRD Section 24)
- All health logs (crisis, symptom, hydration, medication) must be append-only. Never implement an update or overwrite path for a previously synced entry at the API layer. (PRD Sections 23, 24, 40, 53, 54)
- `CrisisLog.severity` must always be derived from `painScore` at write time and must never be independently editable or settable by any client. (PRD Section 53, 54)

### Emergency (SOS)
- The Emergency Medical ID card must render from local storage with zero network dependency, in under 1 second. (PRD Section 32)
- If no connectivity is detected when SOS is triggered, the app must immediately and visibly show a failure-state message to the user. Silently queuing the alert for later retry with no on-screen indication is prohibited. (PRD Section 32)
- SOS-related notification failures must be surfaced immediately, not retried silently in the background the way ordinary sync failures are. (PRD Section 49)
- Do not build any direct integration with hospital dispatch or ambulance systems — this is explicitly out of scope for V1. (PRD Section 32)

### Access Control and Consent
- A caregiver or provider may access a specific warrior's data only if an active `CaregiverLink` or `ConsentGrant` record exists for that relationship, and this must be checked on every relevant API call — never cached at login and assumed valid afterward. (PRD Section 43)
- Provider access to the dashboard requires an explicit, time-limited consent grant. Never grant standing or indefinite provider access by default. (PRD Section 34)
- For any warrior account flagged as a minor, the account must be guardian-controlled by default, with guardian consent required before any data collection or third-party sharing. Do not implement or assume a specific age-of-majority threshold (e.g., 18) as the trigger for the consent-transfer flow — this value is an open legal question pending confirmation against Nigeria's Data Protection Act. If you reach a point where this threshold must be hardcoded to proceed, stop and ask rather than defaulting to 18. (PRD Sections 33, 59)

### Privacy and Compliance
- All data must be encrypted in transit and at rest. Medical ID and lab result fields require field-level encryption. (PRD Section 44)
- Every instance of a caregiver or provider accessing another user's health data must be written to the `AuditLog` model. Do not implement any cross-user data access path that bypasses audit logging. (PRD Section 44)
- Users must be able to export their full data and erase their account, subject to legal retention holds. Do not ship an account-deletion path that fails to cascade correctly per the schema's `onDelete` rules. (PRD Sections 18, 42, 53)
- AI chat logs must be retained minimally and must have user-facing deletion controls. (PRD Section 44)
- Analytics and reporting must be aggregate and de-identified only. No analytics vendor may receive raw health log content. (PRD Section 50)

### Scope
- Do not build diagnosis, treatment prescription, or dosage-change features anywhere in the product. (PRD Section 10)
- Do not build this platform as a replacement for emergency medical services or in-hospital care. (PRD Section 10)
- Do not implement EHR integration, video consultation, WhatsApp notifications, or hospital dispatch integration — all are explicitly excluded from V1. (PRD Sections 10, 21)
- Do not pull Phase 2, Phase 3, or Phase 4 features (PRD Section 60) into the current build. If a task seems to require one, stop and ask rather than building it early.
- Do not gate any core safety feature (crisis logging, medication logging, emergency contacts, SOS, offline Emergency Medical ID) behind a paid tier. Only advanced AI insights, extended storage, and multi-caregiver accounts may be part of a premium tier, and even that model is an unvalidated hypothesis, not a build requirement to monetize aggressively. (PRD Section 46)

### Accessibility and Localization
- All interfaces must meet WCAG 2.2 AA: minimum 4.5:1 text contrast, full keyboard navigability, screen-reader labeling (especially the SOS button and quick-log actions), dynamic text scaling, and status indicators that do not rely on color alone. (PRD Section 37)
- Do not hardcode region-specific assumptions such as emergency phone numbers or phone number formats. These must remain configurable per region even though V1 targets Nigeria. (PRD Section 18)

---

## 4. How the Work Is Arranged

Recommended production folder layout for the Next.js / TypeScript / Prisma / PostgreSQL stack:

```
/sickle-care-plus
├── /prisma
│   ├── schema.prisma          # Locked schema — see Section 2. Do not restructure models.
│   └── /migrations
├── /src
│   ├── /app                   # Next.js App Router pages, grouped by role where relevant
│   │   ├── /(warrior)
│   │   ├── /(caregiver)
│   │   ├── /(provider)
│   │   └── /api               # REST API routes — one folder per resource, matching PRD Section 42
│   │       ├── /auth
│   │       ├── /crisis-logs
│   │       ├── /medications
│   │       ├── /appointments
│   │       ├── /hydration-logs
│   │       ├── /symptom-logs
│   │       ├── /lab-results
│   │       ├── /records
│   │       ├── /emergency
│   │       ├── /caregiver-links
│   │       ├── /provider
│   │       ├── /ai
│   │       ├── /insights
│   │       └── /users
│   ├── /components            # Shared, reusable UI components only
│   ├── /features               # Feature-scoped UI + hooks (crisis-log, medication, sos, ai-chat, etc.)
│   ├── /lib
│   │   ├── /auth              # Session handling, role/consent checks — the ONLY place authorization logic lives
│   │   ├── /db                # Prisma client singleton
│   │   ├── /offline           # Local-first storage layer, sync queue, conflict/needsReview logic
│   │   ├── /ai                # AI proxy client, three-branch escalation classifier, disclaimers
│   │   ├── /notifications      # Push/SMS/email dispatch, never called directly from route handlers
│   │   └── /audit             # AuditLog writer — called from every cross-user data access path
│   ├── /types                  # Shared TypeScript types/interfaces
│   └── /styles                 # Material Design 3 tokens as CSS variables
├── /tests
│   ├── /unit
│   ├── /integration
│   └── /offline-sync
└── AGENTS.md                   # This file
```

**Responsibilities:**
- `/lib/auth` is the only place that decides whether a request is authorized. Route handlers call into it; they never re-implement a permission check inline.
- `/lib/offline` owns the append-only/needsReview conflict logic. UI code never writes directly to local storage without going through this layer.
- `/lib/ai` owns the three-branch escalation classifier and disclaimer injection. No AI response reaches the client without passing through it.
- `/lib/audit` is called by every API route that lets one user view another user's data (caregiver viewing warrior data, provider viewing dashboard). A code review that finds a cross-user read without a corresponding audit write is a defect.
- `/lib/notifications` is the single dispatch point for push/SMS/email so channel-selection logic (Section 35 of the PRD) lives in one place, not scattered across features.

---

## 5. How the Code Should Look

Write code that is clean, readable, modular, strongly typed, and production-ready. Specifically:

- **TypeScript:** `strict` mode on. No `any` unless justified with a comment explaining why a real type isn't available. Prefer explicit return types on exported functions.
- **SOLID and DRY:** One responsibility per module. Shared logic (e.g., consent checks, audit writes, disclaimer text) lives in one place and is imported, never copy-pasted.
- **Prisma:** All database access goes through the Prisma client in `/lib/db`. No inline `new PrismaClient()` scattered across files. Every query touching health data must respect the append-only and `onDelete` rules already defined in the schema — do not write raw update queries that bypass them.
- **API routes:** Every route validates its input (e.g., with a schema validator), returns the consistent error structure defined in PRD Section 49 (`code`, `message`, `field`), and checks authorization before touching data.
- **Naming:** Names should describe intent, not implementation (`flagMedicationConflict`, not `checkThing`). Match the domain language used in the PRD (`Warrior`, `Caregiver`, `Provider`, `SOSEvent`, `needsReview`) rather than inventing new terms for the same concepts.
- **Comments:** Comment the *why*, especially around safety-critical logic (escalation branching, conflict windows, offline sync). Don't comment the obvious.
- **Testing:** Every feature ships with unit tests for its business logic and, where it touches an API route, an integration test covering both the happy path and at least one authorization-failure path. Offline-sync features include a test simulating connectivity loss. AI escalation logic includes adversarial test cases (ambiguous distress language, paraphrased emergencies) per PRD Section 55.
- **No dead code, no commented-out blocks, no TODOs left unexplained** — a TODO must state what's missing and why it wasn't resolved now.

---

## 6. What Counts as Done

No task is complete until this checklist is confirmed, explicitly, in the response:

- [ ] Every requested feature from the task is implemented — nothing more, nothing less.
- [ ] No feature from a later phase (Phase 2, 3, or 4) was introduced.
- [ ] All applicable rules from Section 3 of this file were checked against the change, not just the ones that seemed obviously relevant.
- [ ] Security requirements are preserved: encryption, consent checks, audit logging where applicable.
- [ ] Accessibility requirements are preserved: contrast, keyboard access, screen-reader labels, no color-only status.
- [ ] Locked technology and architecture choices (Section 2) were not altered.
- [ ] Tests were written or updated and pass.
- [ ] TypeScript builds with no errors.
- [ ] Lint passes with no errors.
- [ ] If the change touches the Prisma schema, migrations were generated and the append-only/onDelete rules were respected.

If any box cannot be checked, say so explicitly rather than presenting the task as complete.

---

## 7. What to Do When Unsure

When a requirement is ambiguous, incomplete, or missing from the PRD:

- Do not invent a feature to fill the gap.
- Do not silently expand or narrow the scope of the current task.
- Do not substitute a locked technology for one you find more familiar or "better."
- Do not weaken a business rule, security control, or accessibility requirement to make a task easier to finish.
- Do not guess at a legally or medically sensitive value (e.g., a specific age threshold, a specific compliance deadline) that the PRD has explicitly flagged as an open question (PRD Section 59). Leave it as a clearly marked placeholder and flag it back to the product owner rather than picking a number.
- Do not write code that "mostly" respects a safety rule with an edge case left unhandled, on the assumption it's unlikely to occur.

Instead: stop, state exactly what is ambiguous, reference the relevant PRD section, and ask for clarification before proceeding. When multiple reasonable interpretations exist, name them and ask which one is intended rather than picking one silently.