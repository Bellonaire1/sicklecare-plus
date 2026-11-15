---
trigger: always_on
---

# Coding Standards — Sickle Care+

These rules govern how code is written. They do not redefine what is built — see the PRD and AGENTS.md for scope.

## TypeScript
- `strict` mode is on in `tsconfig.json`. Do not disable or weaken it.
- Do not use `any`. If no real type is available, use `unknown` and narrow it, and add a comment explaining why.
- All exported functions have explicit return types. Do not rely on inference for anything crossing a module boundary.

## Structure and Reuse
- One responsibility per module. Do not mix authorization logic, data access, and UI rendering in the same file.
- Shared logic (consent checks, audit writes, disclaimer text, escalation classification) lives in exactly one place under `/lib` and is imported everywhere it's needed. Do not copy-paste it into a second location.
- Do not instantiate `new PrismaClient()` outside the single client defined in `/lib/db`.

## Error Handling
- Every API route returns the error structure defined in PRD Section 49: `code`, `message`, and `field` where relevant. Do not invent a different error shape per route.
- SOS-related failures are surfaced immediately to the caller, never silently retried in the background (PRD Section 49, AGENTS.md Section 3).

## Naming
- Use the domain language already established in the PRD and AGENTS.md: `Warrior`, `Caregiver`, `Provider`, `SOSEvent`, `needsReview`, `correctsId`. Do not invent parallel terminology for the same concepts.
- Function and variable names describe intent, not mechanism (`flagMedicationConflict`, not `checkStuff`).

## Comments and Dead Code
- Comment the *why* on safety-critical logic (escalation branching, conflict windows, offline sync, consent checks). Do not comment the obvious.
- No commented-out code blocks. Any `TODO` states specifically what is missing and why it wasn't resolved now.

## Testing
- Every feature includes unit tests for its business logic.
- Every API route includes an integration test covering both the happy path and at least one authorization-failure path.
- Offline-sync features include a test simulating connectivity loss.
- AI escalation logic includes adversarial test cases per PRD Section 55 (ambiguous distress language, paraphrased emergencies).
- A task is not complete until tests pass, the TypeScript build succeeds, and lint passes — see AGENTS.md Section 6 for the full Definition of Done.