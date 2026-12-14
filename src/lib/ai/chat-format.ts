/** Safe plain-text parser for AI-generated bold syntax; React escapes every span. */
export function splitChatEmphasis(text: string): Array<{ text: string; bold: boolean }> {
  return text.split(/(\*\*[^*\n]+\*\*)/g).filter(Boolean).map((part) => {
    const bold = part.startsWith('**') && part.endsWith('**') && part.length > 4;
    return { text: bold ? part.slice(2, -2) : part, bold };
  });
}

/** Do not repeat a medical disclaimer already present in the model's answer. */
export function shouldShowDisclaimer(message: string, disclaimer?: string): boolean {
  const cleaned = disclaimer?.trim();
  return Boolean(cleaned && !message.includes(cleaned));
}
