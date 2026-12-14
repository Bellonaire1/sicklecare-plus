import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import bcrypt from 'bcryptjs';
import { formatZodError, resetPasswordSchema } from '@/lib/validations';
import { normalizeEmail } from '@/lib/auth/email';
import { normalizeCode, purposeBoundCode } from '@/lib/auth/tokens';
import { checkRateLimit, rateLimitKeyForRequest } from '@/lib/rateLimit';
import { verifyCsrfToken, CSRF_COOKIE } from '@/lib/auth/csrf';

export async function POST(req: Request) {
  try {
    const csrfToken = req.headers.get('x-csrf-token');
    const csrfCookie = (await cookies()).get(CSRF_COOKIE)?.value ?? null;
    if (!verifyCsrfToken(csrfToken, csrfCookie)) {
      return NextResponse.json(
        { code: 'CSRF_FAILED', message: 'Invalid or missing security token. Please refresh and try again.', field: 'csrf' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parseResult = resetPasswordSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
    }

    const { email, code, password } = parseResult.data;

    const { allowed, retryAfterMs } = checkRateLimit(rateLimitKeyForRequest(req, email));
    if (!allowed) {
      return NextResponse.json(
        { code: 'RATE_LIMITED', message: 'Too many attempts. Please try again in 15 minutes.' },
        { status: 429, headers: { 'Retry-After': String(Math.ceil(retryAfterMs / 1000)) } }
      );
    }

    const normalizedEmail = normalizeEmail(email);
    const normalizedCode = normalizeCode(code);

    if (normalizedCode.length !== 6) {
      return NextResponse.json(
        { code: 'INVALID_INPUT', message: 'The reset code must be 6 digits', field: 'code' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    // Keep the failure message identical whether the account or a valid code
    // is missing, so this endpoint cannot be used to enumerate registered emails.
    if (!user || !user.verificationCode || !user.verificationCodeExpiresAt) {
      return NextResponse.json(
        { code: 'INVALID_RESET_CODE', message: 'The reset code is invalid or has expired. Please request a new code.', field: 'code' },
        { status: 400 }
      );
    }

    if (user.verificationCodeExpiresAt < new Date()) {
      return NextResponse.json(
        { code: 'CODE_EXPIRED', message: 'This code has expired. Please request a new one.', field: 'code' },
        { status: 400 }
      );
    }

    if (user.verificationCode !== purposeBoundCode('reset', normalizedCode)) {
      return NextResponse.json(
        { code: 'INVALID_CODE', message: 'That code does not match the code sent to your email. Please check and try again, or request a new code.', field: 'code' },
        { status: 400 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        verificationCode: null,
        verificationCodeExpiresAt: null,
      },
    });

    return NextResponse.json({ message: 'Password reset successfully. You can now sign in.' });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ code: 'INTERNAL_ERROR', message: 'An internal error occurred' }, { status: 500 });
  }
}
