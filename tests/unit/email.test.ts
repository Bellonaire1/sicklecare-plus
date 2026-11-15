import { describe, expect, it } from 'vitest';
import { normalizeEmail } from '@/lib/auth/email';

describe('normalizeEmail', () => {
  it('lowercases the entire address', () => {
    expect(normalizeEmail('Foo@Bar.com')).toBe('foo@bar.com');
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeEmail('  taiwo.m.bello@gmail.com  ')).toBe('taiwo.m.bello@gmail.com');
  });

  it('handles mixed case together with whitespace', () => {
    expect(normalizeEmail('  User@Example.COM ')).toBe('user@example.com');
  });

  it('keeps already-lowercase emails unchanged', () => {
    expect(normalizeEmail('taiwo.m.bello@gmail.com')).toBe('taiwo.m.bello@gmail.com');
  });
});
