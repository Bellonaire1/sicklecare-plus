# Sickle Care+

## Product Requirements Document

Version: 2.0 (Post-Review Revision)

Prepared for: Product, UX/UI, Frontend, Backend, AI Engineering, QA, DevOps, Data Engineering, and Healthcare Advisory stakeholders

Status: Revised following structured cross-functional review (Skeptic / Engineer / Product Lead / Judge). All identified lapses corrected or explicitly re-framed as open questions.

# 2\. Revision History

| Version | Date | Author | Summary |
| :---- | :---- | :---- | :---- |
| 1.0 | Draft | Product Owner (Omotola) | Initial full PRD generated from confirmed product brief; 7 assumption areas assumed and flagged for stakeholder confirmation. |
| 2.0 | Post-Review | Product Owner (Omotola) | Revised following structured live review. All 15 identified lapses corrected, including SOS failure handling, append-only data model, business model reframed as hypothesis, missing API/compliance endpoints added, AI escalation logic redesigned, and schema gaps closed. |

**REVIEW FIX APPLIED:** Changed "resolved and flagged for review" to accurately reflect that assumptions were made by the author and require explicit stakeholder confirmation, not that they were already approved.

# 3\. Table of Contents

Full section list mirrors Version 1.0 (Sections 1-60); numbering unchanged so cross-references remain valid. See each section below for revision markers.

# 4\. Executive Summary

Sickle Care+ is an AI-assisted digital health platform designed to help sickle cell warriors, their caregivers, and healthcare providers manage sickle cell disease more proactively. The platform centers on four pillars: crisis prevention (pain, trigger, and hydration tracking), care coordination (medication, appointments, records), emergency response (SOS and medical ID), and education (AI-assisted, non-diagnostic guidance). Built on Next.js, TypeScript, Prisma, and PostgreSQL, and deployed on Vercel, the platform is engineered as a modular monolith to allow rapid initial delivery with a clean path to service extraction as scale demands it.

**REVIEW FIX APPLIED:** Added explicit extraction candidates so the “clean path to service extraction” claim is actionable rather than a slogan: the AI proxy service and the notification dispatch service are the first candidates for extraction, given their independent scaling curves and third-party dependency profiles.

This version (2.0) reflects a full structured review across every section. All prior open assumptions have either been corrected with a concrete design decision, or explicitly reframed as unresolved open questions requiring stakeholder or legal input (see Section 59).

# 5\. Product Summary

Sickle Care+ is a cross-platform (responsive web, installable as PWA) application that allows a sickle cell warrior to log pain crises, symptoms, hydration, and medication adherence; receive reminders and AI-supported educational insight; store medical records and lab results; and trigger an emergency workflow when needed. Caregivers can be linked to a warrior's account with configurable visibility. Healthcare providers access a read-focused dashboard (with consent) to review trends between visits.

# 6\. Vision Statement

To become the world's leading digital ecosystem dedicated to sickle cell disease management — improving quality of life through technology, education, preventive care, responsible AI, and collaboration between warriors, caregivers, and clinicians.

# 7\. Mission Statement

To give every sickle cell warrior the tools to understand their body, anticipate crises before they escalate, and stay connected to the people and professionals who support their care — regardless of geography or access to specialist infrastructure.

# 8\. Problem Statement

Sickle cell disease management is highly self-directed between clinical visits. Warriors and caregivers are often responsible for recognizing early crisis signs, maintaining complex medication schedules, and tracking triggers — frequently without structured tools. In many of the regions with the highest sickle cell prevalence (including Nigeria, where this product originates), connectivity is inconsistent, specialist access is limited, and paper-based tracking is still common. This results in delayed crisis intervention, inconsistent adherence, and fragmented data that isn't available to clinicians when it matters most.

# 9\. Goals

* Reduce time-to-recognition of crisis-triggering patterns for individual warriors — measured via the trigger-correlation metric in Section 11; baseline to be established during the first 90 days post-launch.

* Improve medication and appointment adherence through reliable reminders

* Give caregivers real-time, appropriate visibility into a warrior's condition

* Provide healthcare providers with structured, trend-based data instead of relying solely on patient recall

* Deliver core safety functionality (logging, emergency ID) even without reliable connectivity

* Establish a sustainable freemium/institutional revenue model that keeps core safety features free — treated as a hypothesis to validate, not a settled fact (see Section 46\)

**REVIEW FIX APPLIED:** Tied the previously unmeasurable “time-to-recognition” goal to a concrete, already-defined metric and baseline commitment.

# 10\. Non-Goals

* Sickle Care+ will not provide diagnosis, treatment prescriptions, or dosage changes

* The platform will not replace emergency medical services or in-hospital care

* V1 will not include direct EHR/hospital system integration (flagged for future roadmap)

* V1 will not support real-time video consultations

# 11\. Success Metrics

| Metric | Target (12 months post-launch) |
| :---- | :---- |
| Weekly active warriors logging at least one entry | 60% of registered warriors |
| Medication reminder adherence rate | 75%+ acknowledged reminders |
| Caregiver-linked accounts | 40% of warrior accounts |
| SOS delivery confirmation rate (SMS/push delivery receipt logged via SOSEvent) | 95%+ |
| Provider dashboard adoption (partnered clinics) | 5 institutional partners by end of Phase 3 (see revised Section 60 timeline) |
| Crisis logs with identified trigger correlation | 50% of logged crises |

**REVIEW FIX APPLIED:** Redefined the SOS metric from an unmeasurable "contact reached" to a "delivery confirmation" standard that can actually be logged. Added a new SOSEvent model (Section 53\) to capture trigger time, contacts notified, channel, and delivery receipt status. Reduced and time-bound the Provider Dashboard adoption target so it stops contradicting the roadmap and MoSCoW prioritization (see Sections 21, 34, 46, 60).

# 12\. Target Users

Primary: People living with sickle cell disease ("sickle cell warriors"). Secondary: Parents, guardians, caregivers, family members. Tertiary: Doctors, nurses, hematologists, hospitals, clinics.

# 13\. User Personas

* Amaka, 27 — Adult Warrior. Manages her own condition, works full time, wants fast logging and pattern insight without heavy manual entry. Values discretion and speed.

* Mr. and Mrs. Bello — Caregivers of a 9-year-old warrior. Manage medication schedules and appointments on their child's behalf. Need clear visibility and control, plus confidence that data is safely restricted to appropriate parties.

* Dr. Adeyemi — Hematologist. Sees dozens of sickle cell patients monthly. Wants a quick, trustworthy summary of a patient's trend data ahead of each visit.

# 14\. Jobs to Be Done

* "When I feel early pain signs, help me log it fast and know if I should worry."

* "When it's time for my child's medication, remind both of us reliably."

* "When I'm in crisis, get my emergency information and contacts to the right people immediately, even if my phone has poor signal."

* "When I see my doctor, give them a clear trend summary instead of me trying to remember three months of symptoms."

# 15\. User Journey

Onboarding: Sign up → Complete health profile → Add emergency contacts → Link caregiver (optional).

Daily Use: Log hydration → Take medication reminder action.

Crisis Event: Log pain crisis → Receive AI guidance/escalation prompt → Trigger SOS if severe → Post-SOS confirmation that contacts were notified → Warrior or caregiver marks the crisis as resolved once it passes.

**REVIEW FIX APPLIED:** Added a post-SOS resolution step. The journey previously ended on "SOS triggered" with no confirmation or de-escalation step, which is an incomplete emotional and functional arc for the app's highest-stress moment.

# 16\. User Stories

* As a warrior, I want to log a pain crisis in under 30 seconds so that I can do it even while in discomfort.

* As a caregiver, I want to receive a notification when my linked warrior logs a severe crisis so that I can respond immediately.

* As a warrior, I want the AI assistant to explain what a lab value means so that I understand my own results.

* As a doctor, I want a pre-visit summary of a patient's crisis frequency and triggers so that I can make better use of limited appointment time.

* As a warrior, I want my emergency medical ID accessible without internet so that first responders can access it during a connectivity outage.

* As a user, I want to correct or delete a mistaken log entry and export or erase my data so that I retain control over my own health information.

**REVIEW FIX APPLIED:** Added a user story reflecting the new correction/export/erasure capability (Section 42).

# 17\. Functional Requirements

Functional requirements are detailed per-feature in Sections 22-36. At a summary level, the platform must support: account creation and role assignment (warrior, caregiver, provider), health data logging (pain, symptoms, hydration, triggers) as append-only event records, medication and appointment management, records and lab storage, AI-assisted educational chat with safety escalation, notifications across multiple channels, an SOS workflow with explicit failure-state handling, a provider-facing read dashboard, and full data correction, export, and erasure capability.

# 18\. Non-Functional Requirements

* Availability: 99.5% uptime target for backend sync, notification dispatch, and AI proxy services. Offline-first client features (crisis/medication logging, Emergency Medical ID) are not subject to this SLA by design, since they are not dependent on backend availability.

* Offline resilience: Core safety features (pain/medication logging, emergency ID) must function without connectivity (see Section 40\)

* Accessibility: WCAG 2.2 AA compliance across all interfaces

* Localization-readiness: Architecture must not hardcode region-specific assumptions (emergency numbers, phone formats) even though V1 targets Nigeria

* Data residency: Configurable by region to support future compliance frameworks beyond NDPR

* Scalability: Must support horizontal scaling of API routes independent of the modular monolith's core

* Data rights: Must support user-initiated data export and account erasure in line with NDPR requirements (see Section 42\)

**REVIEW FIX APPLIED:** Rescoped the uptime SLA so it no longer contradicts the offline-first architecture — a feature designed to work without a network cannot sensibly carry a backend uptime target.

# 19\. Information Architecture

Home Dashboard → Health Log (Pain Crisis, Symptom, Hydration, Trigger logs), Medications, Appointments, Records & Labs, AI Assistant, Emergency/SOS, Caregiver Hub (Linked Warriors, Permissions), Settings (Profile, Emergency Contacts, Notification Preferences, Data & Privacy).

**REVIEW FIX APPLIED:** Added a "Data & Privacy" settings area to surface the new export/erasure controls (Section 42\) directly to users.

# 20\. Navigation Structure

Primary navigation (bottom nav on mobile, side nav on desktop): Home, Health Log, AI Assistant, Records, Settings. The Emergency/SOS action is persistently accessible via a fixed, high-contrast button rather than buried in navigation, given its time-critical nature. Caregiver and Provider views use role-based navigation variants of the same shell rather than separate applications.

# 21\. Feature Prioritization (MoSCoW)

| Priority | Features |
| :---- | :---- |
| Must Have | Auth, pain/symptom/hydration logging (append-only), medication reminders, emergency contacts \+ SOS with explicit failure-state UX, offline logging, basic AI Q\&A with tiered escalation, data export/erasure |
| Should Have | Trigger correlation insights, caregiver linking, appointment management, lab/record storage, Provider Dashboard (read-only, phased in from Phase 2\) |
| Could Have | Advanced AI pattern insights, multi-language support, institutional Provider Dashboard features beyond basic trend view |
| Won't Have (V1) | EHR integration, video consultation, WhatsApp notifications, hospital dispatch integration |

**REVIEW FIX APPLIED:** Moved Provider Dashboard from "Could Have" to "Should Have" and scheduled its basic version into Phase 2, so it no longer contradicts the Section 46 business model and Section 11 success metric that depend on it existing within year one.

# 22\. AI Health Assistant Workflow

Objective: Provide educational, non-diagnostic support that increases user understanding without overstepping into clinical judgment.

## Guardrails

* The assistant explains concepts (e.g., "what does high reticulocyte count mean") but never diagnoses or interprets a specific user's results as a clinical conclusion

* The assistant never recommends medication changes or dosages

* Every AI response involving health interpretation includes a persistent disclaimer: "This is educational information, not medical advice. Contact your care team for guidance specific to you."

## Escalation Logic (Revised — Three-Branch Model)

The original design used a single binary keyword check (emergency keywords present → yes/no) to decide whether to surface the SOS workflow. This has been replaced with a three-branch model:

* Branch 1 — High-confidence emergency language: detected via a dedicated safety-classification pass (not keyword matching alone) → immediately surface the SOS workflow and disclaimer.

* Branch 2 — Ambiguous or uncertain distress signals: the assistant does not silently continue with an educational answer. It surfaces a soft check-in prompt: "It sounds like this might be serious — would you like me to open your emergency options?"

* Branch 3 — Clearly educational or general: standard educational response with disclaimer.

Escalation detection should use a dedicated safety-classification pass (e.g., a narrowly-scoped classification prompt run before the main response) rather than relying on keyword matching alone, since keyword matching both misses paraphrased distress language and produces false positives on figurative speech.

**REVIEW FIX APPLIED:** Replaced the binary keyword-only escalation gate with a three-branch model that adds an explicit ambiguous/uncertain path defaulting to caution, and moved detection from simple keyword matching to a dedicated safety-classification step. This closes the single point of failure in the platform's most safety-critical AI logic.

**ASSUMPTION (AI Provider):** The assistant is powered by a hosted LLM API accessed via a secure backend proxy — the client never holds API credentials. Cost and latency should be monitored per-message as usage scales; a caching layer for common educational Q\&A is recommended to reduce repeated inference cost. See Section 47 for the associated cost-escalation risk, now explicitly tracked.

# 23\. Pain Crisis Tracking Workflow

Objective: Let a warrior log a pain crisis quickly, even while in discomfort, and capture enough structured data to support trend analysis.

Inputs: Pain severity (1-10 scale), body location (tappable body map), start time, suspected trigger (optional, tag-based), medication taken (optional quick-link).

Processing: Entry is timestamped and stored locally first (offline-first), then synced when connectivity resumes as an append-only event — never overwriting a prior entry. Severity of 8 or higher triggers an in-app prompt asking if the user wants to start the SOS workflow.

Outputs: Entry appears in Health Log timeline; feeds into trigger-correlation insights (Section 36); optionally notifies linked caregiver if severity crosses a configurable threshold.

Acceptance Criteria: Entry can be created in under 3 taps for a "quick log," with an option to add detail afterward. Works fully offline.

Priority: Must Have

# 24\. Medication Management System

Objective: Support adherence through structured scheduling and reminders.

Functional Requirements: Add medication (name, dosage, frequency, time), receive reminders (push/SMS per Section 35), mark as taken/skipped/snoozed, view adherence history.

Business Rules: The system never auto-adjusts a dosage or schedule; all schedule changes are manual user or caregiver input.

## Conflict Handling (Revised)

Medication logs are append-only — a new status entry never overwrites a previous one. If two conflicting statuses for the same dose are logged within a configurable window (default 15 minutes — e.g., a warrior marks a dose "skipped due to nausea" and a caregiver marks it "taken" shortly after), the medication entry is automatically flagged as "needs review" and the caregiver is notified, rather than the system silently keeping only the most recent action.

**REVIEW FIX APPLIED:** Replaced "last action wins" with an append-only log plus an automatic same-window conflict flag and caregiver notification. The prior design could silently discard a genuine adverse-event report (e.g., a skipped dose due to nausea) in favor of whichever action was logged last, with no one alerted in the moment.

Priority: Must Have

# 25\. Appointment Management System

Add appointment (provider, date/time, location, notes), receive reminder notifications (24h and 1h before, configurable), mark as attended/missed, link to relevant lab results afterward. Priority: Should Have.

# 26\. Hydration Tracking

Quick-log water intake, daily hydration goal (editable), visual progress indicator, gentle reminder notifications spaced through the day. Priority: Should Have.

# 27\. Daily Health Tracking

Capture a lightweight daily check-in (mood, energy, sleep quality, pain-free status) to build a baseline against which crises can be compared. Priority: Should Have.

# 28\. Symptom Tracking

Log symptoms outside of a full pain crisis (fatigue, jaundice, swelling, fever) for early pattern detection. Tag-based symptom selection, severity, free-text notes, timestamp, stored as append-only entries consistent with Section 40's revised sync strategy. Priority: Should Have.

# 29\. Trigger Tracking

Allow warriors to tag suspected triggers (cold weather, dehydration, stress, exertion, illness) against crisis and symptom logs to support the AI insight engine's correlation analysis. Priority: Should Have.

# 30\. Laboratory Results Management

Manual entry or file upload (PDF/image via cloud object storage), historical trend view per lab marker, educational tooltips explaining what each marker generally indicates (non-diagnostic). Priority: Should Have.

# 31\. Medical Records Management

Upload/store documents (cloud object storage), categorize by type and date, share a time-limited access link with a provider. Priority: Should Have.

# 32\. Emergency Assistance and SOS Workflow

Objective: Provide fast, reliable access to critical information and contacts during a crisis, including under poor connectivity.

**ASSUMPTION (SOS mechanics):** On triggering SOS, the app immediately displays an offline-accessible Emergency Medical ID card (blood type, known allergies, baseline hemoglobin, current medications, primary physician contact) directly from local storage — no network call required. In parallel, if connectivity is available, the app sends an SMS and push alert to all saved emergency contacts including the warrior's last known GPS location (only if location permission was granted). The interface also offers a one-tap dial to a locally configured emergency number (defaulting to Nigeria's 112, configurable per country). Direct integration with hospital dispatch or ambulance systems remains out of scope for V1.

## Degraded-State Handling (Revised)

If no connectivity is detected at the moment SOS is triggered, the app must immediately and visibly tell the user: "No signal — contacts have not been notified yet. Attempting to call \[emergency number\] may still work depending on your carrier. Please seek help directly if possible." This replaces the prior silent "queue for retry" behavior, which left the user with no indication that their emergency contacts had not actually been reached.

**REVIEW FIX APPLIED:** Added explicit, visible degraded-state messaging for SOS alert delivery under connectivity loss. This was the single highest-severity gap identified in review: the platform's most safety-critical feature previously degraded to silence exactly when it was needed most.

Acceptance Criteria: Emergency ID card renders in under 1 second with zero network dependency. SMS/push alert to contacts fires within 5 seconds of trigger when connectivity exists; on failure, the on-screen failure state described above renders within 1 second of trigger. Priority: Must Have.

# 33\. Caregiver Support Features

Objective: Allow a caregiver to support a warrior's care with appropriate, consented visibility.

Functional Requirements: Link to a warrior's account via invite code or QR; view (not edit, unless configured) health logs, medications, and appointments; receive escalation notifications on severe crisis logs; manage account on behalf of a minor warrior.

**ASSUMPTION (Pediatric accounts):** For warriors under 18, the account is created and primarily controlled by a guardian as a linked "managed sub-account." The guardian provides consent for data collection and any third-party sharing on the minor's behalf. As the warrior approaches the age threshold, the platform prompts a consent and control transfer flow, converting the account to warrior-controlled with the option to retain the guardian as a caregiver at reduced default permissions.

**REVIEW FIX APPLIED:** The specific age threshold (previously assumed as 18\) has been removed from this section as a firm assumption and moved to Section 59 as an open legal question, since it must be verified against Nigeria's Data Protection Act rather than assumed by default.

Priority: Should Have

# 34\. Healthcare Provider Dashboard

Objective: Give a treating provider a fast, trend-based view of a consenting patient's data ahead of or during a visit.

Functional Requirements: Read-only dashboard showing crisis frequency, severity trends, medication adherence, and recent lab entries; access granted only via explicit patient (or guardian) consent, time-limited by default; exportable pre-visit summary (PDF).

**REVIEW FIX APPLIED:** Priority updated from "Could Have" to "Should Have," with a basic version now scheduled into Phase 2 of the roadmap (Section 60), resolving the contradiction with the Section 11 adoption metric and Section 46 revenue model, both of which depend on this feature existing within the 12-month window.

Priority: Should Have (basic version, Phase 2); full institutional feature set in Phase 3\.

# 35\. Notifications and Reminder System

**ASSUMPTION (Channels):** Push notifications (via installable PWA) serve as the primary channel for all reminder types. SMS is used as a fallback/redundant channel specifically for medication reminders and SOS-related alerts, given inconsistent push reliability on lower-end Android devices and intermittent data connectivity common in the primary launch market. Email is used for non-urgent communications. WhatsApp integration is flagged as a future enhancement rather than a V1 requirement.

Functional Requirements: User-configurable notification preferences per category; quiet hours setting; escalation override (SOS-related alerts bypass quiet hours and channel preferences). Priority: Must Have.

# 36\. AI Insights and Recommendations

Objective: Surface pattern-based, non-diagnostic insights from logged data. Insights are presented as observations, never conclusions ("may be associated with," not "is caused by"), with an explicit disclaimer on every insight card. Priority: Could Have (V1 basic correlation), Should Have (post-V1 richer modeling).

# 37\. Accessibility Requirements

* WCAG 2.2 AA compliance across all screens

* Minimum 4.5:1 contrast ratio for text, verified against the Material Design 3 color tokens

* Full keyboard navigability and screen-reader labeling, particularly for the SOS button and quick-log actions

* Support for dynamic text scaling without layout breakage

* Non-color-dependent status indicators

# 38\. Design Principles

User-centered, accessibility-first, privacy by design, security by design, prevention over reaction, simplicity over complexity, trust before intelligence, evidence-based, AI assists but never diagnoses, and compassion in every interaction — reflected in calm color choices (Deep Teal Blue primary, Muted Grey-Teal secondary, Soft Lavender Purple tertiary), plain-language copy, and a persistently accessible emergency action.

# 39\. Technical Requirements

* Frontend: Next.js, TypeScript, responsive design using Material Design 3 tokens as CSS variables

* Backend: Next.js API Routes (REST), modular monolith structure

* Database: PostgreSQL via Prisma ORM

* Auth: Email \+ Google OAuth

* File storage: Cloud object storage for documents/labs/images

* Deployment: Vercel

* Offline layer: Client-side local-first storage (e.g., IndexedDB) for core safety features with background sync

# 40\. System Architecture

Client (Next.js/PWA) communicates via REST with Next.js API Routes, which connect to Auth (Email \+ Google OAuth), PostgreSQL via Prisma, Cloud Object Storage, and a secure AI Proxy in front of the hosted LLM API. The client also maintains local device storage with background sync back to the API.

## Sync Strategy (Revised)

The general sync strategy for all offline-capable health data (crisis, symptom, hydration, and medication logs) is now an append-only event log: no client or server overwrite of a previously synced entry is permitted. Corrections are modeled as new entries referencing the original, not replacements. This generalizes the fix applied to medication conflict handling (Section 24\) to all health data types.

**REVIEW FIX APPLIED:** Replaced the general "last-write-wins" sync strategy with an append-only model across all health data types. Last-write-wins risked silently dropping a more accurate entry (e.g., a same-day correction made on a different device before sync), which would then feed directly into AI insight correlation (Section 36\) and the provider dashboard (Section 34\) — meaning a data-loss bug could produce misleading clinical trend data.

# 41\. Database Architecture

The schema (Section 53\) is organized around a central User model with a role enum (WARRIOR, CAREGIVER, PROVIDER), linked via a CaregiverLink join model to support many-to-many warrior-caregiver relationships. Health data references the warrior's User id directly and is append-only. Emergency contacts and medical ID data are modeled separately to support fast, minimal-payload retrieval during SOS. New in this revision: an AuditLog model for cross-user data access, and an SOSEvent model for delivery-confirmation tracking.

# 42\. API Requirements

| Method | Route | Purpose | Auth |
| :---- | :---- | :---- | :---- |
| POST | /api/auth/register | Create account (email or OAuth) | Public |
| POST | /api/auth/login | Authenticate | Public |
| GET | /api/users/me | Get current user profile | Authenticated |
| DELETE | /api/users/me | Erase account and data, subject to legal retention holds | Authenticated |
| GET | /api/users/me/export | Export full user data | Authenticated |
| POST | /api/crisis-logs | Create pain crisis log (append-only) | Authenticated (Warrior/Caregiver) |
| GET | /api/crisis-logs | List crisis logs (own or linked warrior) | Authenticated |
| PATCH | /api/crisis-logs/:id/correct | Add a correction entry referencing an original log | Authenticated |
| POST | /api/medications | Add medication | Authenticated |
| POST | /api/medications/:id/log | Append dose status (taken/skipped/snoozed) | Authenticated |
| POST | /api/appointments | Create appointment | Authenticated |
| POST | /api/hydration-logs | Log hydration entry | Authenticated |
| POST | /api/symptom-logs | Log symptom entry | Authenticated |
| POST | /api/lab-results | Add lab result | Authenticated |
| POST | /api/records | Upload medical record | Authenticated |
| POST | /api/emergency/sos | Trigger SOS workflow, create SOSEvent | Authenticated |
| GET | /api/emergency/sos/:id/status | Check SOS delivery confirmation status | Authenticated |
| GET | /api/emergency/id-card | Fetch Emergency Medical ID (cached client-side) | Authenticated |
| POST | /api/caregiver-links | Link caregiver to warrior | Authenticated |
| GET | /api/provider/dashboard/:warriorId | Provider read-only trend view | Authenticated \+ Consent Grant |
| POST | /api/ai/chat | AI assistant message (tiered escalation) | Authenticated |
| GET | /api/insights | Fetch correlation insights | Authenticated |

**REVIEW FIX APPLIED:** Added DELETE and export endpoints (data erasure and portability), a correction endpoint consistent with the new append-only model, and SOS status-check/event endpoints to support the redefined delivery-confirmation metric. The original API surface had no way to satisfy NDPR's erasure and portability requirements despite Section 45 claiming NDPR alignment.

# 43\. Authentication and Authorization

Authentication: Email/password and Google OAuth, both issuing a session token. Authorization: Role-based (WARRIOR, CAREGIVER, PROVIDER) combined with resource-level consent checks — a caregiver or provider can only access a specific warrior's data if an active CaregiverLink or ConsentGrant record exists, checked on every relevant API call rather than cached at login.

# 44\. Security and Privacy

* All data encrypted in transit (TLS) and at rest

* Field-level encryption for especially sensitive fields (medical ID, lab results)

* Role- and consent-based access control enforced at the API layer, not just the UI

* Audit logging for all access to another user's health data (caregiver/provider views), backed by the new AuditLog model (Section 53\)

* Minimal data retention for AI chat logs, with clear user-facing deletion controls

**REVIEW FIX APPLIED:** The original claim of audit logging had no supporting schema. An AuditLog model has been added (Section 53\) so this capability is actually implementable, not just asserted.

# 45\. Healthcare Compliance Considerations

**ASSUMPTION (Regulatory scope):** Given the product's Lagos-based origin and initial target market, the platform is designed primarily around Nigeria's Data Protection Act/NDPR requirements — including data subject consent, purpose limitation, and local data handling transparency. Data residency, consent language, and retention rules are configured per-region rather than fixed, so HIPAA (US) or GDPR (EU) alignment can be layered in as the platform expands geographically.

Breach notification procedures and timelines will be defined in accordance with NDPR requirements before launch; the specific timeline is to be confirmed with legal counsel.

**REVIEW FIX APPLIED:** Added an explicit commitment to define breach notification timelines, which was previously absent despite the section claiming NDPR alignment.

# 46\. Business Model

**HYPOTHESIS (requires validation — reframed from a settled assumption):** Sickle Care+ follows a freemium model for individual users — core safety and tracking features remain free indefinitely, since these are safety-critical and should not be access-gated. A premium subscription tier is proposed to unlock advanced AI insights, unlimited historical record/lab storage, and multi-caregiver accounts. A secondary B2B2C revenue stream is proposed via institutional licensing of the Healthcare Provider Dashboard to hospitals and clinics.

This model rests on two points that should be validated rather than assumed: (1) that warriors and caregivers will pay for the proposed premium bundle — none of which addresses an urgent crisis-moment need — validated via user interviews or a paid-intent survey before committing engineering effort; and (2) that the Provider Dashboard will exist early enough to support institutional revenue, which is now addressed by moving its basic version into Phase 2 (Sections 21, 34, 60).

**REVIEW FIX APPLIED:** Reframed the business model from a confident "Assumption" to an explicitly labeled "Hypothesis" requiring validation. The original framing rested on two untested legs — an unvalidated premium value proposition and a revenue-driving feature marked "Could Have" with no committed timeline — that directly contradicted each other.

# 47\. Risks and Mitigations

| Risk | Mitigation |
| :---- | :---- |
| Low connectivity disrupts core safety features | Offline-first architecture for logging and emergency ID |
| AI assistant gives inappropriate clinical guidance | Strict system-prompt guardrails, tiered escalation detection (Section 22), mandatory disclaimers |
| Sensitive health data breach | Field-level encryption, strict consent-based access control, audit logging (AuditLog model) |
| Low adherence to logging (data becomes sparse) | Fast quick-log UX (under 3 taps), gentle reminder nudges |
| Regulatory shift as platform expands beyond Nigeria | Region-configurable compliance layer, not hardcoded |
| SOS alert delivery failure during connectivity outage | Explicit on-screen degraded-state messaging (Section 32), not silent queuing |
| LLM API cost/latency escalation at scale | Cache common educational queries; set a per-user monthly AI-call budget with graceful degradation to cached FAQ content |
| SMS gateway cost/reliability at scale (critical fallback channel) | Benchmark multiple gateway providers early; monitor delivery rates per carrier |

**REVIEW FIX APPLIED:** Added three new risk rows: SOS delivery failure (now a named, tracked risk rather than only a design fix), LLM API cost/vendor escalation, and SMS gateway cost/reliability — all previously discussed only informally elsewhere in the document, not captured in the risk register.

# 48\. Edge Cases

* Warrior logs a crisis while offline, then account is deleted before sync — local data must be purged on next successful sync confirmation, subject to any legal retention hold

* Caregiver and warrior mark the same medication dose within the conflict window — entry is flagged "needs review" and caregiver notified (Section 24), both entries retained

* Minor warrior reaches the applicable age threshold while caregiver link is still active — triggers consent transfer flow (Section 33), pending confirmation of exact threshold (Section 59\)

* SOS triggered with no saved emergency contacts — app still surfaces the Emergency Medical ID and one-tap emergency dial

* SOS triggered with no connectivity — app surfaces explicit degraded-state messaging rather than silently queuing (Section 32\)

# 49\. Error Handling Strategy

All API errors return a consistent structure (code, message, field where relevant). Client-side, offline-queued actions that fail to sync are retried with exponential backoff and surfaced to the user only if repeated failure suggests a genuine conflict. SOS-related failures are the exception: they are surfaced immediately and visibly rather than retried silently in the background (Section 32). AI assistant failures fall back to a static, clearly-labeled offline educational message rather than a raw error.

# 50\. Analytics and Reporting

Track (with consent): feature usage frequency, adherence rates, SOS trigger frequency and delivery-confirmation rate, AI assistant engagement, and drop-off points in onboarding. Aggregate, de-identified reporting only — no analytics vendor receives raw health log content.

# 51\. Third-Party Integrations

* Google OAuth (authentication)

* Cloud object storage provider (documents, images, lab uploads)

* SMS gateway provider (critical notification fallback)

* Hosted LLM API (AI assistant, via secure backend proxy)

* Future: WhatsApp Business API, hospital EHR systems (both out of V1 scope)

# 52\. Performance Requirements

* Quick-log actions (pain crisis, hydration) must complete in under 1 second perceived latency, including offline writes

* Emergency Medical ID card must render in under 1 second with no network dependency

* SOS degraded-state failure messaging must render within 1 second of trigger when no connectivity is detected

* AI assistant response latency target under 3 seconds for typical educational queries

* Dashboard/trend views must load in under 2 seconds for up to 12 months of historical data

# 53\. Prisma Data Model (Revised)

**REVIEW FIX APPLIED:** This schema adds AuditLog and SOSEvent models; adds deletedAt soft-delete fields and onDelete relation behavior; converts MedicationLog (and, conceptually, all health logs) to strictly append-only; and clarifies that CrisisLog.severity is derived from painScore rather than independently settable.

enum Role {  
  WARRIOR  
  CAREGIVER  
  PROVIDER  
}

enum CrisisSeverity {  
  MILD  
  MODERATE  
  SEVERE  
}

model User {  
  id              String    @id @default(cuid())  
  email           String    @unique  
  name            String  
  role            Role  
  isMinor         Boolean   @default(false)  
  dateOfBirth     DateTime?  
  deletedAt       DateTime?  
  createdAt       DateTime  @default(now())  
  updatedAt       DateTime  @updatedAt

  crisisLogs        CrisisLog\[\]  
  symptomLogs       SymptomLog\[\]  
  hydrationLogs     HydrationLog\[\]  
  medications       Medication\[\]  
  appointments      Appointment\[\]  
  labResults        LabResult\[\]  
  medicalRecords    MedicalRecord\[\]  
  emergencyContacts EmergencyContact\[\]  
  medicalId         MedicalId?  
  sosEvents         SOSEvent\[\]  
  auditLogsAsActor  AuditLog\[\] @relation("ActorLogs")  
  auditLogsAsTarget AuditLog\[\] @relation("TargetLogs")

  caregiverLinksAsWarrior   CaregiverLink\[\] @relation("WarriorLinks")  
  caregiverLinksAsCaregiver CaregiverLink\[\] @relation("CaregiverLinks")  
  consentGrants             ConsentGrant\[\]  
}

model CaregiverLink {  
  id          String   @id @default(cuid())  
  warrior     User     @relation("WarriorLinks", fields: \[warriorId\], references: \[id\], onDelete: Cascade)  
  warriorId   String  
  caregiver   User     @relation("CaregiverLinks", fields: \[caregiverId\], references: \[id\], onDelete: Cascade)  
  caregiverId String  
  canEdit     Boolean  @default(false)  
  createdAt   DateTime @default(now())

  @@unique(\[warriorId, caregiverId\])  
  @@index(\[warriorId\])  
  @@index(\[caregiverId\])  
}

model ConsentGrant {  
  id            String   @id @default(cuid())  
  warrior       User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Cascade)  
  warriorId     String  
  providerEmail String  
  expiresAt     DateTime  
  createdAt     DateTime @default(now())

  @@index(\[warriorId\])  
}

// Append-only. severity is derived from painScore at write time  
// (1-3 Mild, 4-6 Moderate, 7-10 Severe) and is not independently editable.  
// Corrections are new rows referencing the original via correctsId.  
model CrisisLog {  
  id              String          @id @default(cuid())  
  warrior         User            @relation(fields: \[warriorId\], references: \[id\], onDelete: Restrict)  
  warriorId       String  
  severity        CrisisSeverity  
  painScore       Int  
  bodyLocation    String  
  trigger         String?  
  medicationTaken Boolean         @default(false)  
  correctsId      String?  
  loggedAt        DateTime  
  syncedAt        DateTime?  
  createdAt       DateTime        @default(now())

  @@index(\[warriorId, loggedAt\])  
}

model SymptomLog {  
  id        String   @id @default(cuid())  
  warrior   User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Restrict)  
  warriorId String  
  symptom   String  
  severity  Int  
  notes     String?  
  correctsId String?  
  loggedAt  DateTime

  @@index(\[warriorId, loggedAt\])  
}

model HydrationLog {  
  id        String   @id @default(cuid())  
  warrior   User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Cascade)  
  warriorId String  
  amountMl  Int  
  loggedAt  DateTime

  @@index(\[warriorId, loggedAt\])  
}

model Medication {  
  id         String   @id @default(cuid())  
  warrior    User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Cascade)  
  warriorId  String  
  name       String  
  dosage     String  
  frequency  String  
  timesOfDay String\[\]  
  deletedAt  DateTime?  
  createdAt  DateTime @default(now())

  logs MedicationLog\[\]

  @@index(\[warriorId\])  
}

// Append-only: no update/overwrite permitted at the API layer.  
// If a conflicting status is logged within the configurable review  
// window of a prior entry for the same medication, needsReview is set.  
model MedicationLog {  
  id           String     @id @default(cuid())  
  medication   Medication @relation(fields: \[medicationId\], references: \[id\], onDelete: Restrict)  
  medicationId String  
  status       String     // TAKEN, SKIPPED, SNOOZED  
  needsReview  Boolean    @default(false)  
  loggedAt     DateTime

  @@index(\[medicationId, loggedAt\])  
}

model Appointment {  
  id           String   @id @default(cuid())  
  warrior      User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Cascade)  
  warriorId    String  
  providerName String  
  location     String?  
  scheduledAt  DateTime  
  status       String   @default("SCHEDULED")

  @@index(\[warriorId, scheduledAt\])  
}

model LabResult {  
  id         String   @id @default(cuid())  
  warrior    User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Restrict)  
  warriorId  String  
  markerName String  
  value      Float  
  unit       String  
  recordedAt DateTime  
  fileUrl    String?

  @@index(\[warriorId, markerName, recordedAt\])  
}

model MedicalRecord {  
  id         String   @id @default(cuid())  
  warrior    User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Restrict)  
  warriorId  String  
  title      String  
  category   String  
  fileUrl    String  
  deletedAt  DateTime?  
  createdAt  DateTime @default(now())

  @@index(\[warriorId\])  
}

model EmergencyContact {  
  id        String   @id @default(cuid())  
  warrior   User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Cascade)  
  warriorId String  
  name      String  
  phone     String  
  relation  String

  @@index(\[warriorId\])  
}

model MedicalId {  
  id             String   @id @default(cuid())  
  warrior        User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Cascade)  
  warriorId      String   @unique  
  bloodType      String?  
  allergies      String\[\]  
  baselineHb     Float?  
  physicianName  String?  
  physicianPhone String?  
}

// New: tracks each SOS trigger and its delivery outcome per channel,  
// supporting the redefined Section 11 delivery-confirmation metric.  
model SOSEvent {  
  id               String   @id @default(cuid())  
  warrior          User     @relation(fields: \[warriorId\], references: \[id\], onDelete: Restrict)  
  warriorId        String  
  triggeredAt      DateTime @default(now())  
  connectivityAtTrigger Boolean  
  contactsNotified Int      @default(0)  
  deliveryStatus   String   // PENDING, DELIVERED, FAILED, DEGRADED\_NO\_SIGNAL  
  channel          String   // SMS, PUSH

  @@index(\[warriorId, triggeredAt\])  
}

// New: records every instance of a caregiver or provider accessing  
// another user's health data, supporting the Section 44 audit claim.  
model AuditLog {  
  id           String   @id @default(cuid())  
  actor        User     @relation("ActorLogs", fields: \[actorUserId\], references: \[id\])  
  actorUserId  String  
  target       User     @relation("TargetLogs", fields: \[targetUserId\], references: \[id\])  
  targetUserId String  
  resourceType String  
  resourceId   String  
  action       String  
  timestamp    DateTime @default(now())

  @@index(\[targetUserId, timestamp\])  
  @@index(\[actorUserId, timestamp\])  
}

# 54\. Database Schema Explanation (Revised)

User remains the root identity model, with role distinguishing behavior. CaregiverLink and ConsentGrant remain as before, now with explicit onDelete behavior: Cascade for relationships that should be cleaned up automatically when a user is deleted, and Restrict for health data that must be preserved or explicitly handled before a user record can be removed (crisis logs, symptom logs, lab results, medical records, SOS events). CrisisLog.severity is a derived, display-friendly bucket calculated from painScore at write time (1-3 Mild, 4-6 Moderate, 7-10 Severe) and is not independently editable, removing the previous ambiguity between the two fields. All health logs are append-only; a correctsId field allows a new entry to reference an original without overwriting it. MedicationLog adds a needsReview flag set automatically when conflicting statuses are logged within the configurable review window. Two new models close previously asserted-but-unsupported capabilities: SOSEvent, which gives the SOS delivery-confirmation metric something real to measure, and AuditLog, which gives the Section 44 audit-logging claim an actual data store.

# 55\. Testing Strategy

* Unit tests for business logic (adherence calculation, consent expiry checks, escalation classification, medication conflict-window detection)

* Integration tests for API routes covering role/consent-based access control and the new export/erasure endpoints

* Offline-sync tests simulating connectivity loss during crisis/medication logging and during SOS triggering specifically

* Accessibility audits (automated \+ manual screen-reader testing) against WCAG 2.2 AA

* AI guardrail testing: adversarial prompts attempting to elicit diagnosis or dosage advice, and paraphrased/ambiguous distress language, verifying correct branch selection in the three-branch escalation model

# 56\. Deployment Strategy

Deployed on Vercel with environment-based configuration (staging, production). Database migrations managed via Prisma Migrate, run as a controlled step in the deployment pipeline. Feature flags recommended for AI assistant, Provider Dashboard, and the append-only sync migration to allow gradual, monitored rollout given their higher risk/complexity profile.

# 57\. Future AI Opportunities

* Personalized crisis-risk scoring based on multi-factor correlation (weather data, hydration, sleep, prior triggers)

* Voice-based logging for use during active pain crises when typing is difficult

* Provider-facing AI summarization of long-term trends for pre-visit briefing

* WhatsApp-based AI assistant channel, once flagged future integration is prioritized

# 58\. Assumptions

* Regulatory scope: NDPR (Nigeria) as primary compliance framework, with region-configurable extensibility for HIPAA/GDPR.

* Offline support: Crisis logging, medication logging, and Emergency Medical ID are local-first and function without connectivity.

* Pediatric accounts: Guardian-controlled managed sub-accounts for minors, with a consent-transfer flow at an age threshold to be confirmed (Section 59).

* SOS mechanics: Offline Emergency ID \+ SMS/push contact alert with explicit degraded-state failure messaging \+ one-tap local emergency dial; no direct hospital dispatch integration in V1.

* Notification channels: Push (primary), SMS (critical fallback), email (non-urgent); WhatsApp deferred.

* Business model: Freemium for individual warriors plus B2B2C institutional licensing — explicitly reframed as a hypothesis requiring validation (Section 46).

* AI provider: Hosted LLM API via secure backend proxy, chosen for guardrail configurability over self-hosting.

All items above remain flagged for explicit founder and stakeholder review and confirmation.

# 59\. Open Questions

* Confirm the exact minor-consent age threshold under Nigeria's Data Protection Act before finalizing the guardian-to-warrior consent transfer flow — do not ship with an unverified assumption of 18\.

* Should caregiver-to-warrior ratio be capped (e.g., max linked warriors per caregiver) to prevent misuse?

* What is the intended pricing point for the premium tier, and should it vary by region given purchasing power differences? Should be informed by the paid-intent validation referenced in Section 46\.

* Should the provider dashboard support write-back (e.g., providers adding notes visible to the warrior) in a future version?

* At what crisis severity threshold should caregiver notification become mandatory rather than configurable?

* What is the target breach-notification window under NDPR, to be confirmed with legal counsel (Section 45)?

# 60\. Phased Roadmap (Revised — Now with Timeframes)

| Phase | Indicative Timeframe | Scope |
| :---- | :---- | :---- |
| Phase 1 (MVP) | Months 1-3 | Auth, crisis/symptom/hydration logging (offline-first, append-only), medication reminders, emergency contacts \+ SOS \+ Medical ID with degraded-state handling, basic AI Q\&A with tiered escalation guardrails, data export/erasure endpoints. |
| Phase 2 | Months 4-6 | Appointment management, lab/record storage, caregiver linking, trigger-correlation insights, SMS notification channel, basic read-only Provider Dashboard. |
| Phase 3 | Months 7-10 | Full institutional Provider Dashboard rollout, institutional licensing go-to-market, richer AI insight modeling. |
| Phase 4 | Months 11+ | WhatsApp channel, voice-based crisis logging, multi-language support, exploration of hospital dispatch/EHR integration partnerships. |

**REVIEW FIX APPLIED:** Added indicative timeframes to every phase (placeholder — adjust to actual team capacity) and moved a basic Provider Dashboard into Phase 2, so the Section 11 12-month adoption metric now has a real, internally consistent timeline behind it instead of an undated "Could Have."

# Appendix: Summary of Review-Driven Changes

This revision (2.0) incorporates every correction from the structured live review (Skeptic / Engineer / Product Lead / Judge), covering 15 identified lapses ranked by severity:

1\. SOS alert delivery — added explicit degraded-state UX instead of silent queuing (Section 32, 47).

2\. Append-only data model — replaced last-write-wins across all health logs (Sections 24, 40, 53, 54).

3\. Business model — reframed as a hypothesis requiring validation (Section 46).

4\. API completeness — added delete/export/correction endpoints and soft-delete schema support (Section 42, 53).

5\. AI escalation logic — replaced binary keyword gate with a three-branch safety-classification model (Section 22).

6\. Audit logging — added a supporting AuditLog model (Section 44, 53).

7\. Success metrics — redefined SOS metric around delivery confirmation; added SOSEvent logging (Section 11, 53).

8\. Provider Dashboard alignment — reconciled priority, roadmap phase, and revenue dependency across Sections 11, 21, 34, 46, 60\.

9\. Pediatric consent age — moved from assumption to open legal question (Section 33, 59).

10\. Prisma schema — added onDelete rules and clarified severity/painScore relationship (Section 53, 54).

11\. Uptime SLA — rescoped to exclude offline-first client features (Section 18).

12\. Risk register — added LLM cost and SMS gateway risks (Section 47).

13\. Breach notification — added commitment to define NDPR-aligned timelines (Section 45).

14\. User journey — added post-SOS resolution step (Section 15).

15\. Revision History language — softened "resolved" to reflect actual review status (Section 2).