import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const CSRF_COOKIE = 'csrf_token';

const secretKey = process.env.SESSION_SECRET || 'sickle-care-plus-dev-secret-key-12345';

function sign(value: string): string {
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
