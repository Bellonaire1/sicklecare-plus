import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { classifyEscalation } from '@/lib/ai/escalation';
import { EDUCATIONAL_DISCLAIMER, EMERGENCY_DISCLAIMER } from '@/lib/ai/disclaimer';
import { getAiEducationalAnswer } from '@/lib/ai/client';
import { aiChatSchema, formatZodError } from '@/lib/validations';

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const body = await req.json();
  const parseResult = aiChatSchema.safeParse(body);

  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { message } = parseResult.data;
  const escalation = classifyEscalation(message);

  // Branch 1 — high-confidence emergency: surface SOS immediately.
  if (escalation.branch === 'EMERGENCY') {
    return NextResponse.json({
      branch: 'EMERGENCY',
      message:
        'The way you described this sounds like a medical emergency. Please use the SOS button or call your local emergency number right away, and do not wait for a reply here.',
      disclaimer: EMERGENCY_DISCLAIMER,
      reason: escalation.reason,
    });
  }

  // Branch 2 — ambiguous distress: soft check-in, never a routine answer.
  if (escalation.branch === 'AMBIGUOUS') {
    return NextResponse.json({
      branch: 'AMBIGUOUS',
      message:
        'It sounds like this might be serious — would you like me to open your emergency options?',
      disclaimer: EDUCATIONAL_DISCLAIMER,
      reason: escalation.reason,
    });
  }

  // Branch 3 — clearly educational: standard answer through the LLM proxy.
  const answer = await getAiEducationalAnswer(message);
  return NextResponse.json({
    branch: 'EDUCATIONAL',
    message: answer,
    disclaimer: EDUCATIONAL_DISCLAIMER,
  });
}
