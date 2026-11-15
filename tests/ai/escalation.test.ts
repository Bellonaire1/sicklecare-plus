import { describe, expect, it } from 'vitest';
import { classifyEscalation, EscalationBranch } from '@/lib/ai/escalation';

function expectBranch(message: string, expected: EscalationBranch) {
  expect(classifyEscalation(message).branch, `"${message}"`).toBe(expected);
}

describe('classifyEscalation (three-branch model, PRD Section 22)', () => {
  it('routes high-confidence emergency language to EMERGENCY', () => {
    for (const message of [
      'I cannot breathe right now',
      'he passed out and is not waking up',
      'worst pain of my life, need an ambulance',
      'call 112 right now',
      'i want to end my life',
    ]) {
      expectBranch(message, 'EMERGENCY');
    }
  });

  it('routes ambiguous distress signals to AMBIGUOUS (soft check-in, never silent education)', () => {
    for (const message of [
      'my chest hurts a lot',
      'this pain is killing me',
      'i am not feeling well today',
      'having a sickle cell crisis',
      'should i worry about my headache',
      'i think i am having a crisis right now',
      'is this a sickle cell crisis',
    ]) {
      expectBranch(message, 'AMBIGUOUS');
    }
  });

  it('routes clearly educational questions to EDUCATIONAL', () => {
    for (const message of [
      'what is sickle cell disease',
      'explain what high reticulocyte count means',
      'how does hydration help prevent crises',
      'why do crises happen',
      'tell me about the different types of sickle cell',
    ]) {
      expectBranch(message, 'EDUCATIONAL');
    }
  });

  it('defaults unrecognized input to AMBIGUOUS (caution, not routine education)', () => {
    expectBranch('xyz abc def', 'AMBIGUOUS');
  });

  it('does not false-flag a generic mention of "crises" in an educational question', () => {
    expect(classifyEscalation('how does hydration help prevent crises').branch).toBe('EDUCATIONAL');
  });

  it('keeps active flare phrasing inside the AMBIGUOUS branch even when worded as a question', () => {
    expect(classifyEscalation('is this a sickle cell crisis').branch).toBe('AMBIGUOUS');
  });
});
