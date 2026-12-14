import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { z } from 'zod';
import { formatZodError } from '@/lib/validations';
import { normalizeCode, purposeBoundCode } from '@/lib/auth/tokens';
import { verifyCsrfToken, CSRF_COOKIE } from '@/lib/auth/csrf';
import { cookies } from 'next/headers';

const verifyEmailSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Verification code is required'),
});

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
    }

    const csrfToken = req.headers.get('x-csrf-token');
    const csrfCookie = (await cookies()).get(CSRF_COOKIE)?.value ?? null;
    if (!verifyCsrfToken(csrfToken, csrfCookie)) {
      return NextResponse.json(
        { code: 'CSRF_FAILED', message: 'Invalid or missing security token. Please refresh and try again.', field: 'csrf' },
        { status: 403 },
      );
    }

    const body = await req.json();
    const parseResult = verifyEmailSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
    }

    const { code } = parseResult.data;
    const normalizedCode = normalizeCode(code);

    if (normalizedCode.length !== 6) {
      return NextResponse.json(
        { code: 'INVALID_INPUT', message: 'The verification code must be 6 digits', field: 'code' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
    });

    if (!user) {
      return NextResponse.json({ code: 'NOT_FOUND', message: 'User not found' }, { status: 404 });
    }

    if (user.emailVerified) {
      return NextResponse.json({ message: 'Email is already verified', emailVerified: true });
    }

    if (!user.verificationCode || !user.verificationCodeExpiresAt) {
      return NextResponse.json(
        { code: 'NO_CODE', message: 'No verification code has been issued for this account. Please request a new code.', field: 'code' },
        { status: 400 }
      );
    }

    if (user.verificationCodeExpiresAt < new Date()) {
      return NextResponse.json(
        { code: 'CODE_EXPIRED', message: 'This code has expired. Please request a new one.', field: 'code' },
        { status: 400 }
      );
    }

    if (user.verificationCode !== purposeBoundCode('verify', normalizedCode)) {
      return NextResponse.json(
        {
          code: 'INVALID_CODE',
          message: `That code does not match the code on file for ${user.email}. Open the most recent email from SickleCare+ sent to this exact address (subject: "Verify Your Email — SickleCare+") and use its code, or request a new one.`,
          field: 'code',
        },
        { status: 400 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        verificationCode: null,
        verificationCodeExpiresAt: null,
      },
    });

    return NextResponse.json({ message: 'Email verified successfully', emailVerified: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ code: 'INTERNAL_ERROR', message: 'An internal error occurred' }, { status: 500 });
  }
}
