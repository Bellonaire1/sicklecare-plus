import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { setSession } from '@/lib/auth/session';
import bcrypt from 'bcryptjs';

import { loginSchema, formatZodError } from '@/lib/validations';
import { normalizeEmail } from '@/lib/auth/email';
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
    const parseResult = loginSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
    }

    const { email, password } = parseResult.data;
    const normalizedEmail = normalizeEmail(email);

    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user || !user.passwordHash) {
      return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Invalid credentials', field: 'email' }, { status: 401 });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Invalid credentials', field: 'password' }, { status: 401 });
    }

    await setSession(user.id, user.role);

    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ code: 'INTERNAL_ERROR', message: 'An internal error occurred' }, { status: 500 });
  }
}
