import { describe, it, expect } from 'vitest';
import { createCsrfToken, verifyCsrfToken, CSRF_COOKIE } from '@/lib/auth/csrf';

describe('CSRF token', () => {
  it('generates a signed token with value.signature format', () => {
    const { token } = createCsrfToken();
    expect(token).toMatch(/^[0-9a-f]+\.[0-9a-f]+$/);
  });

  it('generates unique tokens on each call', () => {
    const a = createCsrfToken().token;
    const b = createCsrfToken().token;
    expect(a).not.toBe(b);
  });

  it('accepts a matching submitted token and cookie value', () => {
    const { token } = createCsrfToken();
    expect(verifyCsrfToken(token, token)).toBe(true);
  });

  it('rejects when the submitted token does not match the cookie', () => {
    const { token } = createCsrfToken();
    const other = createCsrfToken().token;
    expect(verifyCsrfToken(token, other)).toBe(false);
  });

  it('rejects a tampered token even if it matches the cookie', () => {
    const { token } = createCsrfToken();
    const [value, signature] = token.split('.');
    const flipped = value.startsWith('0') ? `1${value.slice(1)}` : `0${value.slice(1)}`;
    expect(verifyCsrfToken(`${flipped}.${signature}`, `${flipped}.${signature}`)).toBe(false);
  });

  it('rejects missing or null values', () => {
    expect(verifyCsrfToken(null, null)).toBe(false);
    expect(verifyCsrfToken(undefined, undefined)).toBe(false);
    expect(verifyCsrfToken('abc', null)).toBe(false);
    expect(verifyCsrfToken(null, 'abc')).toBe(false);
    expect(verifyCsrfToken('', '')).toBe(false);
  });

  it('rejects unsigend garbage', () => {
    expect(verifyCsrfToken('deadbeef', 'deadbeef')).toBe(false);
  });

  it('exports the CSRF cookie name', () => {
    expect(CSRF_COOKIE).toBe('csrf_token');
  });
});
