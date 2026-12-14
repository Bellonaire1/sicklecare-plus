// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  clearSession: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  sendVerificationEmail: vi.fn(),
  verifyCsrfToken: vi.fn(),
}));

vi.mock('@/lib/auth/session', () => ({
  getSession: mocks.getSession,
  clearSession: mocks.clearSession,
}));
vi.mock('@/lib/db', () => ({
  prisma: { user: { findUnique: mocks.findUnique, update: mocks.update } },
}));
vi.mock('@/lib/notifications/email', () => ({
  sendVerificationEmail: mocks.sendVerificationEmail,
}));
vi.mock('@/lib/auth/csrf', () => ({
  CSRF_COOKIE: 'csrf-token',
  verifyCsrfToken: mocks.verifyCsrfToken,
}));
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: 'csrf-token' }) })),
}));

import { POST as verifyEmail } from '@/app/api/auth/verify-email/route';
import { POST as sendVerification } from '@/app/api/auth/send-verification/route';
import { POST as logout } from '@/app/api/auth/logout/route';

const validHeaders = { 'content-type': 'application/json', 'x-csrf-token': 'csrf-token' };

function request(path: string, body?: unknown, headers: HeadersInit = validHeaders): Request {
  return new Request(`http://localhost${path}`, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('authenticated auth endpoint CSRF closure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyCsrfToken.mockReturnValue(true);
    mocks.getSession.mockResolvedValue({ userId: 'user-1' });
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'person@example.com',
      emailVerified: false,
      verificationCode: 'verify:123456',
      verificationCodeExpiresAt: new Date(Date.now() + 60_000),
    });
    mocks.update.mockResolvedValue({});
    mocks.sendVerificationEmail.mockResolvedValue(true);
  });

  it.each([
    ['verify email', verifyEmail, () => request('/api/auth/verify-email', { code: '123456' })],
    ['send verification', sendVerification, () => request('/api/auth/send-verification')],
    ['logout', logout, () => request('/api/auth/logout')],
  ])('rejects a missing or invalid CSRF token for %s', async (_name, handler, makeRequest) => {
    mocks.verifyCsrfToken.mockReturnValue(false);
    const response = await handler(makeRequest());

    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('CSRF_FAILED');
  });

  it('keeps valid email verification behavior with a valid authenticated request', async () => {
    const response = await verifyEmail(request('/api/auth/verify-email', { code: '123456' }));

    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'user-1' },
      data: { emailVerified: true, verificationCode: null, verificationCodeExpiresAt: null },
    }));
  });

  it('keeps verification resend behavior with a valid authenticated request', async () => {
    const response = await sendVerification(request('/api/auth/send-verification'));

    expect(response.status).toBe(200);
    expect(mocks.sendVerificationEmail).toHaveBeenCalledWith('person@example.com', expect.any(String));
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });

  it('returns safely for expired sessions on verification and resend', async () => {
    mocks.getSession.mockResolvedValue(null);

    expect((await verifyEmail(request('/api/auth/verify-email', { code: '123456' }))).status).toBe(401);
    expect((await sendVerification(request('/api/auth/send-verification'))).status).toBe(401);
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });

  it('keeps logout reliable for a valid request and idempotent for an expired session', async () => {
    expect((await logout(request('/api/auth/logout'))).status).toBe(200);
    expect(mocks.clearSession).toHaveBeenCalledTimes(1);

    mocks.clearSession.mockClear();
    mocks.getSession.mockResolvedValue(null);
    const expiredResponse = await logout(request('/api/auth/logout'));

    expect(expiredResponse.status).toBe(200);
    expect(mocks.clearSession).not.toHaveBeenCalled();
  });
});
