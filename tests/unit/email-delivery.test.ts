// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { sendMail, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn();
  return { sendMail, createTransport: vi.fn(() => ({ sendMail })) };
});

vi.mock('nodemailer', () => ({ default: { createTransport } }));

import { isEmailDeliveryConfigured, sendVerificationEmail } from '@/lib/notifications/email';

describe('email delivery truthfulness', () => {
  const envKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM'] as const;
  const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of envKeys) delete process.env[key];
  });

  afterEach(() => {
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  it('fails closed when SMTP configuration is missing', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(isEmailDeliveryConfigured()).toBe(false);
    await expect(sendVerificationEmail('person@example.com', '123456')).resolves.toBe(false);
    expect(createTransport).not.toHaveBeenCalled();
    expect(errorSpy.mock.calls.flat().join(' ')).not.toContain('123456');

    errorSpy.mockRestore();
  });

  it('reports SMTP acceptance without logging the verification code', async () => {
    process.env.SMTP_HOST = 'smtp.example.test';
    process.env.SMTP_USER = 'mailer@example.test';
    process.env.SMTP_PASS = 'local-test-secret';
    process.env.EMAIL_FROM = 'Sickle Care+ <mailer@example.test>';
    sendMail.mockResolvedValue({ messageId: 'message-1' });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await expect(sendVerificationEmail('person@example.com', '123456')).resolves.toBe(true);
    expect(logSpy.mock.calls.flat().join(' ')).not.toContain('123456');

    logSpy.mockRestore();
  });
});
