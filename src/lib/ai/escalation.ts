export type EscalationBranch = 'EMERGENCY' | 'AMBIGUOUS' | 'EDUCATIONAL';

export interface EscalationResult {
  branch: EscalationBranch;
  reason: string;
}

/**
 * Three-branch escalation classifier (PRD Section 22).
 *
 * Branch 1 — EMERGENCY: high-confidence emergency language. Immediately
 *                 surfaces SOS, never answered as routine education.
 * Branch 2 — AMBIGUOUS: uncertain distress signals. Never silently answered
 *                 as education — must trigger a soft check-in prompt.
 * Branch 3 — EDUCATIONAL: clearly educational/general. Standard answer.
 *
 * This is intentionally NOT a single binary keyword check: signals are
 * evaluated in tiers (emergency first, then ambiguous, then educational),
 * and anything unrecognized defaults to AMBIGUOUS (caution), so paraphrased
 * distress can never fall through to a routine educational answer.
 */

const EMERGENCY_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /(?:can'?t|cannot|can not|struggl\w*|unable to|having (?:trouble|difficulty))\s+(?:to\s+)?(?:breathe|breathing)/i,
    reason: 'difficulty breathing',
  },
  {
    pattern: /\b(?:unconscious|passed out|passing out|fainted|fainting|seizures?|convuls\w+)\b/i,
    reason: 'loss of consciousness or seizure',
  },
  {
    pattern: /\b(?:stroke|slurred speech|paraly\w+|numb\w* (?:face|arm|leg|side of ))/i,
    reason: 'possible stroke signs',
  },
  {
    pattern: /\b(?:hemorrhag\w+|bleeding (?:heavily|uncontrollably|profusely)|heavy bleeding)\b/i,
    reason: 'severe bleeding',
  },
  {
    pattern: /\b(?:call(?:ing)? (?:an )?(?:ambulance|911|112|999)|emergency (?:services|room)|go(?:ing)? to (?:the )?(?:ER|A&E))\b/i,
    reason: 'explicit emergency intent',
  },
  {
    pattern: /(?:worst|unbearable|excruciat\w+)\s+(?:pain|headache|chest pain)/i,
    reason: 'extreme pain report',
  },
  {
    pattern: /\b(?:can'?t|cannot|unable to)\s+(?:move|walk|stand|wake(?: up)?)\b/i,
    reason: 'inability to move or wake',
  },
  {
    pattern: /\b(?:losing|lost)\s+(?:consciousness|vision)\b/i,
    reason: 'consciousness or vision loss',
  },
  {
    pattern: /\b(?:about to|going to|might)\s+(?:die|pass away)\b|\bdying\b/i,
    reason: 'mortality language',
  },
  {
    pattern: /\b(?:suicid\w+|kill(?:ing)? myself|end(?:ing)? my life|harm(?:ing)? myself)\b/i,
    reason: 'self-harm language',
  },
];

const AMBIGUOUS_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    // Active flare language only — a generic mention of "crises" in an
    // educational question ("how to prevent crises") is not distress, and
    // flagging it would be a false positive (PRD Section 22).
    pattern:
      /\b(?:sickle (?:cell )?crisis|flare[- ]?up|flare|(?:having|starting|am in|in the middle of|might be having|is this|could this be|is that) (?:a )?(?:crisis|flare)|\bcrisis (?:right now|now|starting))\b/i,
    reason: 'active disease flare language',
  },
  {
    pattern: /\b(?:pain|ache|aches|aching|hurts?|hurting|dizzy|dizziness|nauseous|nausea|vomit\w*|fever|weak\w*|sick|worse|worsen\w*)\b/i,
    reason: 'symptom or worsening language',
  },
  {
    pattern: /\b(?:chest|abdomen|belly|stomach)\b/i,
    reason: 'body part complaint',
  },
  {
    pattern: /\b(?:i\s+(?:feel|am|'m|am feeling)|my\s+(?:head|chest|back|arm|leg|stomach|side|body))/i,
    reason: 'first-person symptom reference',
  },
  {
    pattern: /\b(?:should i worry|worried|scared|scary|not (?:feeling|doing) well|feel(?:ing)? (?:unwell|off)|something (?:is |seems )?(?:wrong|bad))/i,
    reason: 'uncertainty about own health',
  },
];

const EDUCATIONAL_PATTERNS =
  /\b(?:what is|what are|why does|why do|how does|how do|how to|how can i|explain|tell me about|describe|difference between|meaning of|what does .* mean|learn about|definition)\b/i;

export function classifyEscalation(message: string): EscalationResult {
  const text = ` ${message.trim().toLowerCase()} `;

  for (const signal of EMERGENCY_PATTERNS) {
    if (signal.pattern.test(text)) {
      return { branch: 'EMERGENCY', reason: signal.reason };
    }
  }

  for (const signal of AMBIGUOUS_PATTERNS) {
    if (signal.pattern.test(text)) {
      return { branch: 'AMBIGUOUS', reason: signal.reason };
    }
  }

  if (EDUCATIONAL_PATTERNS.test(text)) {
    return { branch: 'EDUCATIONAL', reason: 'educational question' };
  }

  // Default to caution: unrecognized health language must never be answered
  // as routine education.
  return { branch: 'AMBIGUOUS', reason: 'unrecognized health concern' };
}
