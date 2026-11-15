---
name: api-route-scaffolder
description: Use for any new or edited route, endpoint, or server action. Triggers include "add an endpoint", "new route", "API for", "server action".
---

# API Route Scaffolder

Builds REST API routes for Sickle Care+. Laws come from `security.md`, `coding-standards.md`, AGENTS.md Section 3 and Section 6, and PRD Section 42 (API list) and Section 43 (auth).

## Steps

1. Confirm the route exists in the PRD Section 42 endpoint table, or is a correction/export/erasure endpoint added by the same table. Do not add an endpoint outside this list without asking.
2. Require a valid session before anything else (`security.md` Access Control).
3. Check role (`WARRIOR`, `CAREGIVER`, `PROVIDER`) against what the route allows.
4. If the route reads another user's data, check for an active `CaregiverLink` or `ConsentGrant` on every call. Never cache this check at login and reuse it for the session (`security.md`).
5. Validate all input before touching data.
6. Enforce ownership: a warrior only touches their own data unless a valid caregiver/provider grant exists.
7. If the route reads another user's health data, write an `AuditLog` row before returning a response (`security.md`, `database-schema.md`).
8. If the route writes to an append-only table (`CrisisLog`, `SymptomLog`, `HydrationLog`, `MedicationLog`), it must create a new row, never update an existing one. Use the correction-endpoint pattern instead of `PUT`/`PATCH` overwrite.
9. Return errors in the shape `{ code, message, field }` on every failure path (`coding-standards.md`, PRD Section 49).
10. If the route is SOS-related, surface failures immediately to the caller. Never retry silently in the background (PRD Section 49).

## Code Skeleton

```typescript
export async function POST(req: Request) {
  const session = await getSession(req);
  if (!session) return errorResponse("UNAUTHENTICATED", "Sign in required");

  const input = await validateInput(req);
  if (!input.ok) return errorResponse("INVALID_INPUT", input.message, input.field);

  const hasAccess = await checkConsentOrOwnership(session.userId, input.warriorId);
  if (!hasAccess) return errorResponse("FORBIDDEN", "No active consent or ownership");

  if (isCrossUserRead(session.userId, input.warriorId)) {
    await writeAuditLog(session.userId, input.warriorId, "crisis-log", "read");
  }

  const result = await createAppendOnlyEntry(input);
  return jsonResponse(result);
}

function errorResponse(code: string, message: string, field?: string) {
  return jsonResponse({ code, message, field }, { status: 400 });
}
```

## Traps

- Checking auth once at login and trusting it for the rest of the session.
- Skipping the `AuditLog` write on a cross-user read because the route "just returns data."
- Implementing `PATCH` as an overwrite on an append-only entity instead of a correction row.
- Returning a different error shape per route.
- Letting an SOS route retry quietly instead of surfacing failure immediately.

## Verify Before Done

- [ ] Session check happens before any data access.
- [ ] Consent/ownership check runs on this specific call, not cached.
- [ ] Error responses match `{ code, message, field }` everywhere.
- [ ] Cross-user reads write to `AuditLog`.
- [ ] Append-only routes never overwrite; they only add rows.
- Write tests for: happy path, authorization-failure path, audit-log-write assertion, and (if SOS) immediate-failure-surfacing behavior.