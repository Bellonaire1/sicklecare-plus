import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { generateSecureVerificationCode, purposeBoundCode } from '@/lib/auth/tokens';
import { sendVerificationEmail } from '@/lib/notifications/email';
import { verifyCsrfToken, CSRF_COOKIE } from '@/lib/auth/csrf';
import { cookies } from 'next/headers';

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

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
    });

    if (!user) {
      return NextResponse.json({ code: 'NOT_FOUND', message: 'User not found' }, { status: 404 });
    }

    if (user.emailVerified) {
      return NextResponse.json({ message: 'Email is already verified', emailVerified: true });
    }

    const verificationCode = generateSecureVerificationCode();
    const verificationCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        verificationCode: purposeBoundCode('verify', verificationCode),
        verificationCodeExpiresAt,
      },
    });

    // Await the send so a real failure surfaces instead of a false "sent" message
    const sent = await sendVerificationEmail(user.email, verificationCode);
    if (!sent) {
      return NextResponse.json(
        { code: 'EMAIL_SEND_FAILED', message: 'We could not confirm delivery of the verification email. Please try again after email delivery is available.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ message: 'Verification code sent to your email address' });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ code: 'INTERNAL_ERROR', message: 'An internal error occurred' }, { status: 500 });
  }
}
