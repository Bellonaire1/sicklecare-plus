import { describe, expect, it } from 'vitest';
import { checkRateLimit, rateLimitKeyForRequest } from '@/lib/rateLimit';

describe('checkRateLimit', () => {
  it('allows requests up to the limit within a window', () => {
    const key = 'ip-a:user@example.com';
    for (let i = 0; i < 5; i++) {
      expect(checkRateLimit(key, 5, 60_000).allowed).toBe(true);
    }
  });

  it('blocks the next request once the limit is reached', () => {
    const key = 'ip-b:user@example.com';
    for (let i = 0; i < 5; i++) {
      checkRateLimit(key, 5, 60_000);
    }
    const result = checkRateLimit(key, 5, 60_000);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterMs).toBeGreaterThan(0);
  });

  it('tracks each email + IP combination independently', () => {
    checkRateLimit('ip-c:a@example.com', 5, 60_000);
    expect(checkRateLimit('ip-c:b@example.com', 5, 60_000).allowed).toBe(true);
    expect(checkRateLimit('ip-d:a@example.com', 5, 60_000).allowed).toBe(true);
  });

  it('resets the counter after the window elapses', async () => {
    const key = 'ip-e:user@example.com';
    for (let i = 0; i < 5; i++) {
      checkRateLimit(key, 5, 50);
    }
    expect(checkRateLimit(key, 5, 50).allowed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(checkRateLimit(key, 5, 50).allowed).toBe(true);
  });
});

describe('rateLimitKeyForRequest', () => {
  it('builds a composite key from the first forwarded IP and the normalized email', () => {
    const req = new Request('http://localhost/api/auth/forgot-password', {
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
    });
    expect(rateLimitKeyForRequest(req, ' User@Example.COM ')).toBe('203.0.113.7:user@example.com');
  });

  it('falls back to a static key when no IP header is present', () => {
    const req = new Request('http://localhost/api/auth/reset-password');
    expect(rateLimitKeyForRequest(req, 'user@example.com')).toBe('unknown:user@example.com');
  });
});
