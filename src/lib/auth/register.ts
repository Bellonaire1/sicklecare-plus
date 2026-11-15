import { prisma } from '@/lib/db';
import { normalizeEmail } from '@/lib/auth/email';
import { generateSecureVerificationCode } from '@/lib/auth/tokens';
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
  };
  alreadyExisted: boolean;
  /** Present only on a fresh create; the route sends it to the user's email. */
  verificationCode: string | null;
}

/**
 * Idempotent account creation keyed by normalized email.
 *
 * Registration deliberately does NOT check-then-create: that pattern has a
 * TOCTOU race where two concurrent requests can both observe "no user" and
 * both issue a create, leaving one caller to crash on a unique-constraint
 * error (currently surfacing as a 500). Instead, a single `user.create` is
 * issued and the database's unique index on `email` is the sole authority.
 *
 * A retry or a concurrent duplicate is caught on that one write as a P2002
 * unique violation and resolved by returning the already-existing account, so
 * N identical requests produce exactly one row and every caller receives a
 * successful, stable response. Account-creation side effects (verification and
 * welcome emails) belong to the route and are intentionally NOT repeated for
 * duplicates, keeping the operation side-effect idempotent as well.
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
        verificationCode,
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
      // A concurrent or retried request won the race for this email. The
      // operation is idempotent: return the account that already exists.
      const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });

      if (!existing) {
        // The unique index reported a collision but no row was found — the
        // state is inconsistent and must never be silently papered over.
        throw error;
      }

      return {
        user: {
          id: existing.id,
          email: existing.email,
          name: existing.name,
          role: existing.role,
          emailVerified: existing.emailVerified,
        },
        alreadyExisted: true,
        verificationCode: null,
      };
    }

    throw error;
  }
}
