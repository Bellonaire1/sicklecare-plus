/**
 * Normalizes a user-supplied email address before storage or lookup.
 * Emails are stored and compared case-insensitively so that e.g.
 * "Foo@Bar.com" and "foo@bar.com" resolve to the same account and can never
 * become two conflicting rows.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
