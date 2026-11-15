import { SYSTEM_GUARDRAILS, EDUCATIONAL_DISCLAIMER } from './disclaimer';

/**
 * Server-only proxy client for the hosted LLM API. Credentials are read from
 * environment variables and never exposed to the client. When no API is
 * configured, returns a curated educational answer so the feature remains
 * demoable and safe.
 */
export async function getAiEducationalAnswer(message: string): Promise<string> {
  const apiUrl = process.env.AI_API_URL?.trim();
  const apiKey = process.env.AI_API_KEY?.trim();
  const model = process.env.AI_MODEL?.trim() || 'gpt-4o-mini';

  if (!apiUrl || !apiKey) {
    return curatedAnswer();
  }

  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: SYSTEM_GUARDRAILS },
          { role: 'user', content: message },
        ],
        temperature: 0.4,
        max_tokens: 400,
      }),
    });

    if (!res.ok) {
      throw new Error(`AI API returned ${res.status}`);
    }

    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text === 'string' && text.trim()) {
      return text.trim();
    }
    throw new Error('AI API returned an empty response');
  } catch (error) {
    console.error('[AI] LLM request failed, falling back to curated answer:', error);
    return curatedAnswer();
  }
}

function curatedAnswer(): string {
  return (
    'Here is some general educational information about sickle cell disease: it is an inherited condition ' +
    'where red blood cells become stiff and crescent-shaped, which can block blood flow and cause episodes of ' +
    'pain. Staying hydrated, avoiding extreme temperature changes, and keeping up with your care plan can help ' +
    'many people manage the condition day to day. ' +
    EDUCATIONAL_DISCLAIMER
  );
}
