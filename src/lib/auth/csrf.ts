import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const CSRF_COOKIE = 'csrf_token';
export const DEV_FALLBACK_CSRF_SECRET = 'sickle-care-plus-dev-secret-key-12345';

/**
 * Resolves the CSRF signing secret. Enforces a valid, unique secret in production
 * and prevents accidental use of the hardcoded development fallback.
 */
export function getCsrfSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret === DEV_FALLBACK_CSRF_SECRET) {
      throw new Error(
        'SESSION_SECRET environment variable is missing or insecure. A unique, cryptographically strong secret is required in production.'
      );
    }
    return secret;
  }
  return secret || DEV_FALLBACK_CSRF_SECRET;
}

function sign(value: string): string {
  const secretKey = getCsrfSecret();
  return createHmac('sha256', secretKey).update(value).digest('hex');
}

function hasValidSignature(signed: string): boolean {
  const [value, signature] = signed.split('.');
  if (!value || !signature) return false;
  const expected = Buffer.from(sign(value));
  const provided = Buffer.from(signature);
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

/**
 * Double-submit CSRF token, signed with the app secret so the cookie value
 * cannot be forged by an attacker who controls only the cookie.
 */
export function createCsrfToken(): { token: string } {
  const value = randomBytes(32).toString('hex');
  return { token: `${value}.${sign(value)}` };
}

export function verifyCsrfToken(
  submitted: string | null | undefined,
  cookieValue: string | null | undefined
): boolean {
  if (!submitted || !cookieValue) return false;
  if (submitted !== cookieValue) return false;
  return hasValidSignature(submitted);
}
