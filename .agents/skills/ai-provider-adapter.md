---
name: ai-provider-adapter
description: Use for anything inside the AI layer. Triggers include "AI adapter", "prompt", "escalation", "disclaimer", "provider switching", "DeepSeek", "Claude integration", "AI chat", "insights".
---

# AI Provider Adapter

Builds the AI assistant layer for Sickle Care+. Laws come from `ai-pipeline.md`, PRD Section 22 (AI workflow), Section 36 (insights), Section 47 (cost risk), and Section 49 (error handling).

## Steps

1. Route every AI call through the single adapter interface. No feature code calls a vendor SDK or endpoint directly (`ai-pipeline.md`).
2. Normalize any vendor-specific response shape inside the adapter only. Nothing above the adapter should know which vendor answered.
3. Run escalation classification before any response reaches the user. Three branches: high-confidence emergency language surfaces SOS immediately; ambiguous or uncertain distress triggers a soft check-in prompt; clearly educational messages get a standard response (`ai-pipeline.md`, PRD Section 22).
4. Append the mandatory disclaimer in the pipeline itself for any health-interpretive response. Do not trust the model to include it on its own.
5. Never let a response diagnose, interpret a specific result as a clinical conclusion, or recommend a medication change or dosage. Enforce this after generation, not just by instruction.
6. Phrase AI-generated insights as correlational observations only — "may be associated with," never "is caused by" (PRD Section 36).
7. Monitor cost and latency per call regardless of which vendor is active. Apply the same per-user monthly budget and graceful degradation to cached educational content either way (PRD Section 47).
8. On a vendor timeout or error, fall back to the static, clearly labeled offline message. Never show a raw error or retry silently for a chat response (PRD Section 49).
9. Do not build automatic silent failover between vendors unless explicitly specified. A provider switch is a deliberate, tested decision.
10. Keep system instructions and safety rules in one shared source used for whichever vendor is active.

## Code Skeleton

```typescript
async function getAIResponse(message: string, context: Context): Promise<AIResponse> {
  const classification = await classifyEscalation(message); // vendor-agnostic step

  if (classification === "emergency") {
    return { type: "sos_surface", disclaimer: STANDARD_DISCLAIMER };
  }
  if (classification === "ambiguous") {
    return { type: "check_in_prompt", disclaimer: STANDARD_DISCLAIMER };
  }

  const raw = await aiAdapter.send(message, context); // adapter hides DeepSeek/Claude
  const safe = enforceNeverDiagnose(raw);
  return { type: "educational", text: safe, disclaimer: STANDARD_DISCLAIMER };
}
```

## Traps

- Calling a vendor SDK directly from a feature file instead of the adapter.
- Skipping escalation classification for one vendor because it "seems safe enough."
- Trusting the model's raw output to include the disclaimer on its own.
- Building automatic silent failover between vendors without a spec.
- Hardcoding a model name, context window, or price assumption into feature code.
- Phrasing an insight as causal ("this caused your crisis") instead of correlational.

## Verify Before Done

- [ ] No feature code imports a vendor SDK directly.
- [ ] Escalation classification runs identically for every configured vendor.
- [ ] Disclaimer is present on every health-interpretive response, added by the pipeline.
- [ ] No response recommends diagnosis, treatment, or dosage.
- [ ] Cost/latency budget applies regardless of vendor.
- Write tests for: adversarial escalation cases (ambiguous and paraphrased distress), disclaimer presence, identical guardrail behavior across configured vendors, and timeout fallback to the static message.