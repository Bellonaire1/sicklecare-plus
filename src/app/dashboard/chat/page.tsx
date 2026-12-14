'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import ButtonSpinner from '@/components/ButtonSpinner';
import { splitChatEmphasis, shouldShowDisclaimer } from '@/lib/ai/chat-format';
import '../screens.css';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  branch?: 'EMERGENCY' | 'AMBIGUOUS' | 'EDUCATIONAL';
  disclaimer?: string;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  text: 'Hi! I can answer educational questions about sickle cell disease, such as how hydration relates to well-being or what to ask at a clinic appointment.',
  branch: 'EDUCATIONAL',
};

function openEmergencyOptions() {
  window.dispatchEvent(new CustomEvent('sicklecare:open-sos'));
}

export default function ChatPage() {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const hasInitializedScroll = useRef(false);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => {
        if (!res.ok) throw new Error('Not authenticated');
      })
      .catch(() => router.push('/auth?mode=login'));
  }, [router]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const messagesElement = scrollRef.current;
      if (!messagesElement) return;
      if (!hasInitializedScroll.current) {
        hasInitializedScroll.current = true;
        messagesElement.scrollTop = 0;
        return;
      }
      const distanceFromBottom = messagesElement.scrollHeight - messagesElement.scrollTop - messagesElement.clientHeight;
      if (distanceFromBottom > 96) return;
      messagesElement.scrollTo({ top: messagesElement.scrollHeight, behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [messages]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || isSending) return;

    const userMessage: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsSending(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });

      const data = await res.json();

      if (res.ok) {
        const assistantMessage: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.message,
          branch: data.branch,
          disclaimer: data.disclaimer,
        };
        setMessages((prev) => [...prev, assistantMessage]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.message || 'Something went wrong. Please try again.',
            branch: 'EDUCATIONAL',
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: 'Network error. Please try again.',
          branch: 'EDUCATIONAL',
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const clearChat = () => setMessages([WELCOME_MESSAGE]);

  return (
    <section className="chat-shell" aria-labelledby="chat-page-title">
      <div className="screen-header">
        <h1 id="chat-page-title" className="screen-title">AI Assistant</h1>
        <p className="screen-subtitle">Educational guidance only — never medical advice. Chat messages are not saved to your account. Leaving this screen may clear the conversation.</p>
      </div>

      <p className="chat-privacy-note">AI questions are sent to DeepSeek, an external AI provider, for processing. Do not include names, contact details or private medical records. AI responses may be inaccurate and are not medical advice.</p>

      <aside className="chat-emergency-hint" aria-label="Emergency support">
        Severe or sudden symptoms? <button type="button" onClick={openEmergencyOptions}>View emergency options</button>.
      </aside>
      {messages.length === 1 && (
        <div className="chat-starters" aria-label="Suggested educational questions">
          {[
            'What is sickle cell disease?',
            'How can hydration affect well-being?',
            'What should I ask at a clinic appointment?',
          ].map((question) => (
            <button key={question} type="button" className="chat-starter" onClick={() => setInput(question)}>
              {question}
            </button>
          ))}
        </div>
      )}
      <div className="chat-messages" ref={scrollRef} role="log" aria-live="polite" aria-label="Chat messages">
        {messages.map((msg) => {
          const bubbleClass =
            msg.branch === 'EMERGENCY'
              ? 'chat-bubble chat-bubble--emergency'
              : msg.branch === 'AMBIGUOUS'
                ? 'chat-bubble chat-bubble--ambiguous'
                : msg.role === 'user'
                  ? 'chat-bubble chat-bubble--user'
                  : 'chat-bubble chat-bubble--assistant';

          return (
            <div key={msg.id} className={bubbleClass}>
              {splitChatEmphasis(msg.text).map((part, index) => part.bold ? <strong key={index}>{part.text}</strong> : <span key={index}>{part.text}</span>)}
              {shouldShowDisclaimer(msg.text, msg.disclaimer) && <div className="chat-disclaimer">{msg.disclaimer}</div>}
              {msg.role === 'assistant' && msg.branch === 'EMERGENCY' && (
                <div className="chat-actions">
                     <button type="button" className="sc-btn sc-btn--primary" onClick={openEmergencyOptions}>
                    Open Emergency Options
                  </button>
                </div>
              )}
              {msg.role === 'assistant' && msg.branch === 'AMBIGUOUS' && (
                <div className="chat-actions">
                   <button type="button" className="sc-btn sc-btn--primary" onClick={openEmergencyOptions}>
                    Yes — show emergency options
                  </button>
                  <button type="button" className="sc-btn sc-btn--outline" onClick={() => setMessages((prev) => prev.filter((m) => m.id !== msg.id))}>
                    I&apos;m okay
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {isSending && <div className="chat-bubble chat-bubble--assistant">Typing…</div>}
      </div>

      <form className="chat-input-row" onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}>
        <input
          className="sc-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Ask about sickle cell…"
          aria-label="Message"
          disabled={isSending}
        />
        <button type="submit" className="sc-btn sc-btn--primary" disabled={isSending}>
          {isSending && <ButtonSpinner />}
          {isSending ? 'Sending…' : 'Send'}
        </button>
      </form>
      <button type="button" className="sc-btn sc-btn--text chat-clear-action" onClick={clearChat}>
        Clear chat history
      </button>
    </section>
  );
}
