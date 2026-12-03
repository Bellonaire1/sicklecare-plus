import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { setSession } from '@/lib/auth/session';
import { registerSchema, formatZodError } from '@/lib/validations';
import { sendVerificationEmail, sendWelcomeEmail } from '@/lib/notifications/email';
import { createOrReturnAccount } from '@/lib/auth/register';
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
    const parseResult = registerSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
    }

    const { email, password, name, middleName, role, dateOfBirth } = parseResult.data;

    // Attempt atomic account creation.
    // Database unique constraint on email prevents race conditions.
    const result = await createOrReturnAccount({
      email,
      password,
      name,
      middleName,
      role,
      dateOfBirth,
    });

    // SECURITY GATE: If the email already exists, NEVER create a session and
    // NEVER expose existing account details. Direct the user to sign in.
    if (result.alreadyExisted || !result.user) {
      return NextResponse.json(
        {
          code: 'ACCOUNT_EXISTS',
          message: 'An account with this email already exists. Please sign in or reset your password.',
          field: 'email',
        },
        { status: 409 }
      );
    }

    const { user, verificationCode } = result;

    let verificationEmailSent = false;
    if (verificationCode) {
      // Account creation confirmed (prisma.user.create succeeded) — send the welcome email in the background.
      void sendWelcomeEmail(user.email, user.name);

      // The verification code must reach the user or they cannot verify. Await the
      // send so a serverless function cannot be frozen mid-flight and drop it.
      verificationEmailSent = await sendVerificationEmail(user.email, verificationCode);
    }

    // ONLY genuinely newly created accounts receive an authenticated session.
    await setSession(user.id, user.role);

    return NextResponse.json(
      {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        emailVerified: user.emailVerified,
        accountCreated: true,
        verificationEmailSent,
        message: verificationEmailSent
          ? 'Account created. Check your email for the verification code; it expires in 15 minutes.'
          : 'Account created, but the verification email could not be delivered. Request a new code after email delivery is configured.',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json({ code: 'INTERNAL_ERROR', message: 'An internal error occurred' }, { status: 500 });
  }
}
