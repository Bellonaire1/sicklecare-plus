// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeCode, purposeBoundCode } from '@/lib/auth/tokens';

describe('one-time code purposes', () => {
  it('binds verification and reset to different purposes', () => {
    expect(purposeBoundCode('verify', '123456')).toBe('verify:123456');
    expect(purposeBoundCode('reset', '123456')).toBe('reset:123456');
    expect(purposeBoundCode('verify', '123456')).not.toBe(purposeBoundCode('reset', '123456'));
  });
  it('keeps copied email codes normalizable', () => {
    expect(purposeBoundCode('verify', normalizeCode('123 456'))).toBe('verify:123456');
  });
});
