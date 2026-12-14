import { describe, expect, it } from 'vitest';
import { splitChatEmphasis, shouldShowDisclaimer } from '@/lib/ai/chat-format';

describe('AI chat presentation', () => {
  it('renders Markdown bold markers as safe structured text', () => {
    expect(splitChatEmphasis('1. **Genetics:** One copy')).toEqual([
      { text: '1. ', bold: false },
      { text: 'Genetics:', bold: true },
      { text: ' One copy', bold: false },
    ]);
  });
  it('does not treat HTML markup as executable', () => {
    expect(splitChatEmphasis('<script>alert(1)</script>')).toEqual([{ text: '<script>alert(1)</script>', bold: false }]);
  });
  it('suppresses a repeated medical disclaimer', () => {
    const d = 'This is educational information, not medical advice.';
    expect(shouldShowDisclaimer('Details. ' + d, d)).toBe(false);
    expect(shouldShowDisclaimer('Details.', d)).toBe(true);
    expect(shouldShowDisclaimer('Details.')).toBe(false);
  });
});
