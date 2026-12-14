import crypto from 'crypto';

/**
 * Generates a cryptographically secure 32-byte hex token.
 * Uses crypto.randomBytes(32) strictly per security requirements.
 */
export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Generates a cryptographically secure numeric verification code derived from crypto.randomBytes(32).
 * Never uses Math.random() or crypto.randomInt().
 */
export function generateSecureVerificationCode(): string {
  const buffer = crypto.randomBytes(32);
  // Derive 6-digit verification code from cryptographically secure random bytes
  const number = buffer.readUInt32BE(0);
  const code = (number % 900000 + 100000).toString();
  return code;
}

/**
 * Normalizes a user-entered code. Codes may be copied from the email with
 * spaces or separators attached (e.g. "123 456" or "123-456"); keep only the
 * digits before comparing.
 */
export function normalizeCode(raw: string): string {
  return raw.replace(/\D/g, '');
}

/** Prevent a password-reset code from doubling as an email-verification code,
 * and vice versa, while retaining the existing User.verificationCode column.
 * Callers send only the six digits to the user; the database stores a purpose tag.
 */
export type AuthCodePurpose = 'verify' | 'reset';

export function purposeBoundCode(purpose: AuthCodePurpose, code: string): string {
  return `${purpose}:${code}`;
}
