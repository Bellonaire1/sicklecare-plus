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

    // Idempotent by email: a retry or concurrent duplicate resolves to the
    // existing account instead of a conflict error. `createOrReturnAccount`
    // owns the race handling (single create + P2002 recovery) so no
    // check-then-create window exists anywhere in this flow.
    const { user, alreadyExisted, verificationCode } = await createOrReturnAccount({
      email,
      password,
      name,
      middleName,
      role,
      dateOfBirth,
    });

    if (!alreadyExisted && verificationCode) {
      // Account creation confirmed (prisma.user.create succeeded) — send the welcome email in the background.
      void sendWelcomeEmail(user.email, user.name);

      // The verification code must reach the user or they cannot verify. Await the
      // send so a serverless function cannot be frozen mid-flight and drop it,
      // which would leave the account unverifiable until the user manually resends.
      await sendVerificationEmail(user.email, verificationCode);
    }

    await setSession(user.id, user.role);

    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      emailVerified: user.emailVerified,
      alreadyExisted,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ code: 'INTERNAL_ERROR', message: 'An internal error occurred' }, { status: 500 });
  }
}
