// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  sendVerificationEmail: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  verifyCsrfToken: vi.fn(() => true),
}));

vi.mock('@/lib/auth/session', () => ({ getSession: mocks.getSession }));
vi.mock('@/lib/db', () => ({ prisma: { user: { findUnique: mocks.findUnique, update: mocks.update } }, pgPool: {} }));
vi.mock('@/lib/notifications/email', () => ({
  sendVerificationEmail: mocks.sendVerificationEmail,
  sendPasswordResetEmail: mocks.sendPasswordResetEmail,
}));
vi.mock('@/lib/auth/csrf', () => ({ verifyCsrfToken: mocks.verifyCsrfToken, CSRF_COOKIE: 'csrf-token' }));
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: 'csrf-token' }) })),
}));
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, retryAfterMs: 0 })),
  rateLimitKeyForRequest: vi.fn(() => 'test-key'),
}));

import { POST as resendHandler } from '@/app/api/auth/send-verification/route';
import { POST as forgotHandler } from '@/app/api/auth/forgot-password/route';

describe('email-auth delivery failure contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ userId: 'user-1' });
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'person@example.com',
      emailVerified: false,
      verificationCode: null,
      verificationCodeExpiresAt: null,
    });
    mocks.update.mockResolvedValue({});
    mocks.sendVerificationEmail.mockResolvedValue(false);
    mocks.sendPasswordResetEmail.mockResolvedValue(false);
  });

  it('does not report a verification resend as successful when delivery fails', async () => {
    const response = await resendHandler(new Request('http://localhost/api/auth/send-verification', {
      method: 'POST',
      headers: { 'x-csrf-token': 'csrf-token' },
    }));
    const body = await response.json();

    expect(response.status).toBe(502);
    expect(body.code).toBe('EMAIL_SEND_FAILED');
    expect(body.message).not.toContain('sent');
    expect(mocks.update.mock.calls[0][0].data.verificationCode).toMatch(/^verify:\d{6}$/);
  });

  it('does not claim password-reset delivery and preserves anti-enumeration status', async () => {
    const request = new Request('http://localhost/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-csrf-token': 'csrf-token' },
      body: JSON.stringify({ email: 'person@example.com' }),
    });
    const response = await forgotHandler(request);
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(body.message).not.toContain('on its way');
    expect(body.message).not.toContain('delivered');
    expect(mocks.update.mock.calls[0][0].data.verificationCode).toMatch(/^reset:\d{6}$/);
  });
});
