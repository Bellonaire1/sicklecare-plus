// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  getSessionSecret,
  encrypt,
  decrypt,
  DEV_FALLBACK_SESSION_SECRET,
} from '@/lib/auth/session';
import {
  getCsrfSecret,
  createCsrfToken,
  verifyCsrfToken,
  DEV_FALLBACK_CSRF_SECRET,
} from '@/lib/auth/csrf';
import { shouldUseSecureCookies } from '@/lib/auth/cookies';

function setNodeEnv(value: string) {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

describe('Authentication & Session Secret Security Gate', () => {
  const originalEnv = process.env;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env = { ...originalEnv };
    setNodeEnv(originalNodeEnv || 'test');
  });

  afterEach(() => {
    process.env = originalEnv;
    setNodeEnv(originalNodeEnv || 'test');
  });

  describe('Session JWT Secret Resolution', () => {
    it('uses the development fallback secret in non-production when SESSION_SECRET is unset', () => {
      delete process.env.SESSION_SECRET;
      setNodeEnv('test');

      const secret = getSessionSecret();
      expect(new TextDecoder().decode(secret)).toBe(DEV_FALLBACK_SESSION_SECRET);
    });

    it('uses custom SESSION_SECRET when provided in non-production', () => {
      process.env.SESSION_SECRET = 'my-custom-test-secret-12345';
      setNodeEnv('test');

      const secret = getSessionSecret();
      expect(new TextDecoder().decode(secret)).toBe('my-custom-test-secret-12345');
    });

    it('throws an error in production when SESSION_SECRET is unset', () => {
      delete process.env.SESSION_SECRET;
      setNodeEnv('production');

      expect(() => getSessionSecret()).toThrowError(
        /SESSION_SECRET environment variable is missing or insecure/
      );
    });

    it('throws an error in production when SESSION_SECRET is whitespace only', () => {
      process.env.SESSION_SECRET = '   ';
      setNodeEnv('production');

      expect(() => getSessionSecret()).toThrowError(
        /SESSION_SECRET environment variable is missing or insecure/
      );
    });

    it('throws an error in production when SESSION_SECRET is set to the hardcoded dev fallback', () => {
      process.env.SESSION_SECRET = DEV_FALLBACK_SESSION_SECRET;
      setNodeEnv('production');

      expect(() => getSessionSecret()).toThrowError(
        /SESSION_SECRET environment variable is missing or insecure/
      );
    });

    it('successfully encrypts and decrypts session payload in production with a valid strong secret', async () => {
      process.env.SESSION_SECRET = 'strong-production-grade-session-secret-at-least-32-chars';
      setNodeEnv('production');

      const payload = {
        userId: 'usr_test_123',
        role: 'WARRIOR',
        expires: Date.now() + 3600000,
      };

      const token = await encrypt(payload);
      expect(token).toBeDefined();
      expect(typeof token).toBe('string');

      const decrypted = await decrypt(token);
      expect(decrypted).not.toBeNull();
      expect(decrypted?.userId).toBe(payload.userId);
      expect(decrypted?.role).toBe(payload.role);
    });
  });

  describe('CSRF Signing Secret Resolution', () => {
    it('uses the development fallback secret in non-production when SESSION_SECRET is unset', () => {
      delete process.env.SESSION_SECRET;
      setNodeEnv('test');

      expect(getCsrfSecret()).toBe(DEV_FALLBACK_CSRF_SECRET);
    });

    it('throws an error in production when SESSION_SECRET is unset for CSRF', () => {
      delete process.env.SESSION_SECRET;
      setNodeEnv('production');

      expect(() => getCsrfSecret()).toThrowError(
        /SESSION_SECRET environment variable is missing or insecure/
      );
    });

    it('throws an error in production when SESSION_SECRET equals dev fallback for CSRF', () => {
      process.env.SESSION_SECRET = DEV_FALLBACK_CSRF_SECRET;
      setNodeEnv('production');

      expect(() => getCsrfSecret()).toThrowError(
        /SESSION_SECRET environment variable is missing or insecure/
      );
    });

    it('generates and verifies CSRF tokens in production with a valid strong secret', () => {
      process.env.SESSION_SECRET = 'strong-production-grade-session-secret-at-least-32-chars';
      setNodeEnv('production');

      const { token } = createCsrfToken();
      expect(token).toBeDefined();
      expect(verifyCsrfToken(token, token)).toBe(true);
    });
  });

  describe('Cookie transport security', () => {
    it('does not mark cookies secure for explicit loopback HTTP production QA', () => {
      setNodeEnv('production');
      process.env.NEXTAUTH_URL = 'http://localhost:3000';
      process.env.ALLOW_INSECURE_LOCAL_COOKIES = 'true';

      expect(shouldUseSecureCookies()).toBe(false);
    });

    it('keeps cookies secure unless local HTTP is explicitly opted into', () => {
      setNodeEnv('production');
      process.env.NEXTAUTH_URL = 'http://localhost:3000';

      expect(shouldUseSecureCookies()).toBe(true);
    });

    it('keeps cookies secure for HTTPS production', () => {
      setNodeEnv('production');
      process.env.NEXTAUTH_URL = 'https://sicklecare.example';
      process.env.ALLOW_INSECURE_LOCAL_COOKIES = 'true';

      expect(shouldUseSecureCookies()).toBe(true);
    });

    it('fails closed to secure cookies when production URL is absent or invalid', () => {
      setNodeEnv('production');
      delete process.env.NEXTAUTH_URL;
      process.env.ALLOW_INSECURE_LOCAL_COOKIES = 'true';
      expect(shouldUseSecureCookies()).toBe(true);

      process.env.NEXTAUTH_URL = 'not-a-url';
      expect(shouldUseSecureCookies()).toBe(true);
    });
  });
});
