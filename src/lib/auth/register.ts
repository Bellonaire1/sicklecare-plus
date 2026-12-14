import { prisma } from '@/lib/db';
import { normalizeEmail } from '@/lib/auth/email';
import { generateSecureVerificationCode, purposeBoundCode } from '@/lib/auth/tokens';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';

export type AccountRole = 'WARRIOR' | 'CAREGIVER' | 'PROVIDER';

export interface RegisterInput {
  email: string;
  password: string;
  name: string;
  middleName?: string | null;
  role: AccountRole;
  dateOfBirth: string;
}

export interface RegisterResult {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    emailVerified: boolean;
  } | null;
  alreadyExisted: boolean;
  /** Present only on a fresh create; the route sends it to the user's email. */
  verificationCode: string | null;
}

/**
 * Account creation keyed by normalized email.
 *
 * Registration deliberately does NOT check-then-create: that pattern has a
 * TOCTOU race where two concurrent requests can both observe "no user" and
 * both issue a create, leaving one caller to crash on a unique-constraint
 * error (surfacing as a 500). Instead, a single `user.create` is
 * issued and the database's unique index on `email` is the sole authority.
 *
 * A retry or a concurrent duplicate is caught on that write as a P2002
 * unique violation. Crucially, duplicate attempts MUST NEVER return existing user
 * profile data or verification tokens, as doing so would allow account takeover.
 * Instead, duplicate requests safely report `alreadyExisted: true` with `user: null`,
 * allowing the API layer to reject the attempt with a 409 Conflict without creating a session.
 */
export async function createOrReturnAccount(input: RegisterInput): Promise<RegisterResult> {
  const normalizedEmail = normalizeEmail(input.email);

  const verificationCode = generateSecureVerificationCode();
  const verificationCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const passwordHash = await bcrypt.hash(input.password, 10);

  try {
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        name: input.name,
        middleName: input.middleName || null,
        role: input.role,
        dateOfBirth: new Date(input.dateOfBirth),
        emailVerified: false,
        verificationCode: purposeBoundCode('verify', verificationCode),
        verificationCodeExpiresAt,
      },
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        emailVerified: user.emailVerified,
      },
      alreadyExisted: false,
      verificationCode,
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      // A unique-constraint collision occurred on email: this account already exists.
      // SECURITY: Do not query or expose the existing user record, and do not provide
      // verification codes. Return alreadyExisted: true with user: null so the route can reject with 409.
      return {
        user: null,
        alreadyExisted: true,
        verificationCode: null,
      };
    }

    throw error;
  }
}
