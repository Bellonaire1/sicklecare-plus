import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { formatZodError, forgotPasswordSchema } from '@/lib/validations';
import { normalizeEmail } from '@/lib/auth/email';
import { generateSecureVerificationCode, purposeBoundCode } from '@/lib/auth/tokens';
import { sendPasswordResetEmail } from '@/lib/notifications/email';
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
    const parseResult = forgotPasswordSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
    }

    const { email } = parseResult.data;

    const { allowed, retryAfterMs } = checkRateLimit(rateLimitKeyForRequest(req, email));
    if (!allowed) {
      return NextResponse.json(
        { code: 'RATE_LIMITED', message: 'Too many attempts. Please try again in 15 minutes.' },
        { status: 429, headers: { 'Retry-After': String(Math.ceil(retryAfterMs / 1000)) } }
      );
    }

    const normalizedEmail = normalizeEmail(email);

    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    // Respond identically whether or not the account exists so the endpoint
    // cannot be used to enumerate registered emails. Only known accounts get
    // a code stored and an email sent.
    if (user) {
      const resetCode = generateSecureVerificationCode();
      const resetCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

      // Reuses the existing verificationCode fields; the schema is locked so a
      // dedicated reset-token column is not available. Tradeoff: an in-flight
      // email-verification code is replaced by the reset code. Flagged to the
      // product owner for a future schema change.
      await prisma.user.update({
        where: { id: user.id },
        data: {
          verificationCode: purposeBoundCode('reset', resetCode),
          verificationCodeExpiresAt: resetCodeExpiresAt,
        },
      });

      const sent = await sendPasswordResetEmail(user.email, resetCode);
      if (!sent) {
        // Keep the response indistinguishable from an unknown account. This
        // prevents delivery failures from becoming an account-enumeration oracle.
        return NextResponse.json({
          message: 'If an account exists for that email, a reset code may be sent. If you do not receive one, try again later.',
        }, { status: 202 });
      }
    }

    return NextResponse.json({ message: 'If an account exists for that email, a reset code may be sent. If you do not receive one, try again later.' });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ code: 'INTERNAL_ERROR', message: 'An internal error occurred' }, { status: 500 });
  }
}
