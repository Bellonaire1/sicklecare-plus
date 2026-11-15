---
name: money-billing-guardrail
description: Use for anything mentioning payment, subscription, pricing, credits, refunds, paywall, or billing. Triggers include "add payment", "subscription tier", "pricing", "paywall", "billing", "Stripe", "Flutterwave", "charge the user".
---

# Money & Billing Guardrail

Stops unsafe or invented billing work on Sickle Care+. Laws come from `money-billing.md`, PRD Section 46, and AGENTS.md Section 7 ("When Unsure").

There is no payment processor, subscription schema, or pricing logic anywhere in the PRD or Prisma schema. This skill's job is to prevent one from being invented.

## Steps

1. Read `money-billing.md` before writing anything related to payment or pricing.
2. Confirm the task does not gate a core safety feature — crisis logging, medication logging, emergency contacts, SOS, or the offline Emergency Medical ID — behind any payment. This is never allowed, regardless of how the task is phrased (PRD Section 46).
3. Confirm no payment provider, currency field, or subscription model exists yet in the schema. It does not.
4. If the task requires implementing billing or payment functionality, stop. Do not add a provider (Stripe, Flutterwave, Paystack, or otherwise) and do not invent a Prisma `Payment` or `Subscription` model.
5. Flag the gap back to the product owner with the specific question (e.g., "what provider, what currency, what schema should this use?") instead of picking a reasonable-sounding implementation.
6. If a billing model is specified later, it must be added to the PRD and Prisma schema first. Only then does this skill gain real implementation steps.

## Code Skeleton

None. The correct output of this skill is a flag, not code.

```text
STOP: This task asks for [payment/subscription/pricing] functionality.
No payment processor, currency handling, or billing schema is defined in the
Sickle Care+ PRD or Prisma schema (money-billing.md). Building this now would
mean inventing a requirement.

Before I proceed, please confirm:
- Which payment provider should be used?
- What currency and amount-storage convention?
- Should this be added to the Prisma schema and PRD first?
```

## Traps

- Adding a payment SDK because the task "obviously" needs one.
- Paywalling any safety feature to make a "premium tier" task easier to complete.
- Inventing a `Payment`, `Subscription`, or `Price` Prisma model on your own initiative.
- Assuming a currency or amount format (e.g., kobo, cents) that was never specified.

## Verify Before Done

- [ ] No safety feature was gated behind payment.
- [ ] No payment provider, schema, or pricing logic was added.
- [ ] The task was flagged back with a specific, answerable question.
- Write no feature tests for billing — write one test confirming safety features remain accessible without any payment-related check in the code path.