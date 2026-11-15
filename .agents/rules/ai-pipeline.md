---
trigger: glob
---

# AI Pipeline Rules — Sickle Care+

This file governs how the AI assistant is implemented, regardless of which model provider sits behind it. It does not name a specific vendor as a locked dependency — the vendor is swappable; the safety behavior is not.

## Provider Abstraction — Mandatory
- All AI calls go through a single internal adapter interface (e.g., `/lib/ai/provider`). No feature code calls a vendor SDK or vendor HTTP endpoint directly.
- The adapter is the only module aware of which vendor (DeepSeek, Claude, or any other) is active. Everything above the adapter — escalation logic, disclaimers, insight generation, chat handling — must work identically no matter which vendor is plugged in underneath.
- Do not write vendor-specific quirks (message formatting, response parsing, streaming behavior, tool-call syntax) anywhere outside the adapter. If a vendor's response shape differs from another's, normalize it inside the adapter before it reaches the rest of the app.
- Switching the active provider must be a configuration change, not a code change to feature logic. If implementing a feature requires touching anything outside the adapter to support a specific vendor, that is a sign the abstraction is leaking — stop and fix the boundary rather than special-casing the vendor in place.
- Never hardcode a specific model name, context window size, token limit, or pricing assumption into feature code. These live in configuration, read by the adapter.

## Safety Guardrails Live in the Pipeline, Not the Prompt
- The three-branch escalation model (PRD Section 22) — high-confidence emergency language → immediate SOS surface; ambiguous/uncertain distress → soft check-in prompt; clearly educational → standard response — is implemented as pipeline logic that wraps the model's output, not as an instruction trusted to any single vendor's system prompt alone.
- Escalation classification is provider-agnostic: whichever vendor is active must pass through the same classification step before a response is shown to the user. Do not assume one vendor is "safe enough" to skip this step and another isn't — the same guardrail logic runs identically regardless of backend.
- The mandatory disclaimer ("This is educational information, not medical advice. Contact your care team for guidance specific to you.") is appended by the pipeline itself for any response classified as health-interpretive, not left to the model to include on its own. Never trust a vendor's raw output to reliably self-disclaim.
- The assistant must never diagnose, interpret a specific user's results as a clinical conclusion, or recommend a medication change or dosage — this is enforced by the pipeline's response handling (e.g., checked or constrained after generation), not assumed from vendor behavior alone (PRD Section 22).
- AI-generated insights are phrased as correlational observations only, never causal conclusions — this phrasing constraint applies to the pipeline's presentation layer and is not something to leave up to a specific vendor's tone by default (PRD Section 36).

## Shared Instructions, Not Vendor-Specific Prompts
- System instructions, safety rules, and disclaimer text are maintained in one shared source (e.g., a single prompt/config file) used to construct the request regardless of which vendor is active. Do not maintain a separate, diverging prompt per vendor — if vendor-specific phrasing is genuinely required, isolate it to the smallest possible adapter-level difference and keep the safety-relevant content identical across vendors.
- If a vendor requires a different instruction format (e.g., a system role field vs. a prepended instruction block), that formatting difference is handled in the adapter. The content of the instructions themselves does not change based on vendor.

## Credentials and Transport
- The client never holds or transmits an AI API credential directly, for either vendor. All calls go through the secure backend proxy (PRD Section 22, Section 40).
- API keys for whichever vendor is active are stored as environment configuration, never committed, never logged, and never returned in any API response or error message.

## Cost, Latency, and Failure Handling
- Monitor cost and latency per call regardless of vendor, since both are named as a tracked risk (PRD Section 47). Do not assume one vendor is "cheap enough" to skip budgeting logic — apply the same per-user monthly AI-call budget and graceful degradation to cached educational content for either vendor.
- If the active vendor's API times out or errors, fall back to the static, clearly-labeled offline educational message defined in PRD Section 49 — never a raw error, and never a silent retry loop for a user-facing chat response.
- If a vendor-specific outage or rate-limit makes the active provider unusable, the adapter may fail over to a configured fallback provider only if this behavior has been explicitly specified — do not build an automatic silent vendor-switch on your own initiative, since a switch changes response characteristics (tone, latency, safety-classification behavior) that should be a deliberate, tested decision, not an automatic one.

## Testing
- Escalatsion, disclaimer, and never-diagnose guardrail tests (PRD Section 55) run against whichever vendor is configured in the test environment, and must pass regardless of which one that is. A guardrail test suite that only passes against one vendor is incomplete.
- Adversarial test cases (ambiguous distress language, paraphrased emergencies, attempts to elicit a diagnosis or dosage recommendation) are vendor-agnostic fixtures — run the same fixtures against any provider before considering a provider swap safe to ship.