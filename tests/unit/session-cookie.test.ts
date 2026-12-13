// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cookieSet = vi.fn();

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ set: cookieSet })),
}));
vi.mock('@/lib/auth/cookies', () => ({
  shouldUseSecureCookies: vi.fn(() => true),
}));

import { clearSession, setSession } from '@/lib/auth/session';

describe('session cookie lifecycle', () => {
  beforeEach(() => vi.clearAllMocks());

  it('uses matching scope and security attributes when expiring the session cookie', async () => {
    await setSession('user-1', 'WARRIOR');
    const sessionCookie = cookieSet.mock.calls[0][2];
    await clearSession();
    const clearCookie = cookieSet.mock.calls[1][2];

    expect(cookieSet.mock.calls[0][0]).toBe('session');
    expect(cookieSet.mock.calls[1][0]).toBe('session');
    expect(cookieSet.mock.calls[1][1]).toBe('');
    expect(sessionCookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
    expect(clearCookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
    expect(clearCookie.expires.getTime()).toBe(0);
  });
});
